// Building the challenge furniture: pins, target panels, explosive barrels,
// bumpers and the target ring. The layout itself lives in challenges.js; this
// module turns each entry into a Rapier body and a small, readable mesh, and
// hands the prop back to the level like any other object, so the ragdoll, the
// scoring, the explosion chains and the mesh sync do not need to know it is new.
//
// Everything here is deliberately light: a handful of primitives per prop, no
// textures, no new shaders. A challenge adds thirty bodies at most.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { arenaSpecs, ringSpec, markerSpecs, zoneSpec } from './challenges.js';
import { TARGET_POINTS } from './modes/points.js';

const lambert = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
/** Mark anything the challenge arena adds so closeLevelForChallenge never hides it. */
const keep = (obj) => { obj.userData = obj.userData || {}; obj.userData.challengeKeep = true; return obj; };

/** Small text sprites (pin numbers, hoop numbers, landing labels), cached by text. */
const textCache = new Map();
function labelSprite(text, { color = '#ffffff', bg = '#0c1217', size = 0.9, round = false } = {}) {
  const key = `${text}|${color}|${bg}|${round}`;
  let tex = textCache.get(key);
  if (!tex) {
    const c = document.createElement('canvas');
    // wide plates get a wide canvas and a big bold font, so a value like
    // "+500 PTS" still reads from the sling forty metres away
    c.width = round ? 128 : 320;
    c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = bg;
    if (round) {
      g.beginPath();
      g.arc(64, 64, 58, 0, Math.PI * 2);
      g.fill();
      g.lineWidth = 8;
      g.strokeStyle = color;
      g.stroke();
    } else {
      g.fillRect(4, 10, 312, 108);
      g.lineWidth = 8;
      g.strokeStyle = color;
      g.strokeRect(8, 14, 304, 100);
    }
    g.fillStyle = color;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const maxW = round ? 104 : 286;
    let f = round ? 66 : 86;
    g.font = `900 ${f}px Arial, sans-serif`;
    while (g.measureText(text).width > maxW && f > 20) {
      f -= 4;
      g.font = `900 ${f}px Arial, sans-serif`;
    }
    g.fillText(text, round ? 64 : 160, 68);
    tex = new THREE.CanvasTexture(c);
    if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
    textCache.set(key, tex);
  }
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  if (round) sp.scale.set(size, size, 1);
  else sp.scale.set(size * 2.5, size, 1);
  return sp;
}

/** A floating arrow-and-diamond beacon above a target that must be found first. */
function buildBeacon(color, scale = 1) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color });
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.55, 4), mat);
  arrow.rotation.x = Math.PI;
  arrow.position.y = 0.5;
  g.add(arrow);
  const orb = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.2, 0),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 })
  );
  orb.position.y = 1.08;
  g.add(orb);
  g.scale.setScalar(scale);
  return g;
}

/** The body colour of each kind of challenge prop, drawn as a few primitives. */
function buildPropMesh(spec) {
  const g = new THREE.Group();
  const cast = (mesh) => { mesh.castShadow = true; mesh.receiveShadow = true; return mesh; };
  if (spec.tag === 'pin') {
    // A standing human pin: legs, arms, torso, head and neck band, all sized by
    // the prop's own scale so the carnival lane gets the bigger figures.
    const s = (spec.half && spec.half.y ? spec.half.y / 0.87 : 1);
    const cream = lambert(0xf7f3ea);
    const red = lambert(spec.accent || 0xe8573f);
    const dark = lambert(0x252a31);
    for (const side of [-1, 1]) {
      const leg = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.125 * s, 0.15 * s, 0.62 * s, 10), cream));
      leg.position.set(0, -0.56 * s, side * 0.17 * s);
      g.add(leg);
      const shoe = cast(new THREE.Mesh(new THREE.BoxGeometry(0.34 * s, 0.14 * s, 0.22 * s), dark));
      shoe.position.set(0.08 * s, -0.8 * s, side * 0.17 * s);
      g.add(shoe);
      const arm = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.105 * s, 0.12 * s, 0.6 * s, 8), cream));
      arm.position.set(0, 0.04 * s, side * 0.38 * s);
      arm.rotation.x = side * 0.22;
      g.add(arm);
      const glove = cast(new THREE.Mesh(new THREE.SphereGeometry(0.13 * s, 8, 6), red));
      glove.position.set(0, -0.27 * s, side * 0.46 * s);
      g.add(glove);
    }
    const torso = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.27 * s, 0.3 * s, 0.66 * s, 12), cream));
    torso.position.y = 0.04 * s;
    g.add(torso);
    const belt = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.31 * s, 0.31 * s, 0.14 * s, 12), red));
    belt.position.y = -0.22 * s;
    g.add(belt);
    // a red target ring on the chest and a small neckerchief make the figure read
    const chest = cast(new THREE.Mesh(new THREE.TorusGeometry(0.15 * s, 0.045 * s, 6, 16), red));
    chest.position.set(0.29 * s, 0.1 * s, 0);
    chest.rotation.y = Math.PI / 2;
    g.add(chest);
    const neck = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.13 * s, 0.16 * s, 0.2 * s, 10), red));
    neck.position.y = 0.42 * s;
    g.add(neck);
    const head = cast(new THREE.Mesh(new THREE.SphereGeometry(0.21 * s, 12, 10), lambert(0xf1c9a5)));
    head.position.y = 0.62 * s;
    g.add(head);
    // the pin's number floats above the head, facing the sling
    const pinNo = Number((spec.id || '').split('-').pop());
    if (Number.isFinite(pinNo)) {
      const label = labelSprite(String(pinNo + 1), { color: '#1a1205', bg: '#ffd166', size: 0.56 * s, round: true });
      label.position.set(0, 1.18 * s, 0);
      g.add(label);
    }
  } else if (spec.tag === 'target') {
    const glow = spec.target === 'bonus' ? 0.8 : spec.target === 'hidden' ? 0.55 : 0.35;
    const py = (spec.parts && spec.parts.panel && spec.parts.panel.offset.y) || 0.62;
    // the board is wide across the lane and thin down it, with its bullseye on
    // the -x face: the face the sling sees
    const panel = cast(new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 1.44, 1.24),
      new THREE.MeshLambertMaterial({ color: spec.color, emissive: spec.color, emissiveIntensity: glow })
    ));
    panel.position.y = py;
    g.add(panel);
    // a bonus panel wears a floating diamond, so it is never mistaken for scenery
    if (spec.target === 'bonus') {
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), new THREE.MeshLambertMaterial({ color: 0xffd166, emissive: 0xffa000, emissiveIntensity: 0.8 }));
      gem.position.y = 1.75;
      gem.name = 'bonus-gem';
      g.add(gem);
    }
    const bull = cast(new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.07, 6, 16), lambert(spec.accent || 0xffd75e)));
    bull.rotation.y = Math.PI / 2;
    bull.position.set(-0.115, py, 0);
    g.add(bull);
    const dot = cast(new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), lambert(spec.accent || 0xffd75e)));
    dot.position.set(-0.125, py, 0);
    g.add(dot);
    // the post and foot the body actually stands on
    const post = cast(new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.24, 0.14), lambert(0x8d949a)));
    post.position.x = 0.12;
    g.add(post);
    const foot = cast(new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.1, 1.16), lambert(0x3a4148)));
    foot.position.y = -0.64;
    g.add(foot);
  } else if (spec.tag === 'barrel') {
    const drum = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 1.1, 12), lambert(spec.color)));
    g.add(drum);
    for (const y of [-0.28, 0.28]) {
      const band = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.375, 0.375, 0.09, 12), lambert(0xffd75e)));
      band.position.y = y;
      g.add(band);
    }
    const cap = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 10), lambert(0x2c3238)));
    cap.position.y = 0.55;
    g.add(cap);
  } else if (spec.tag === 'bumper') {
    const base = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.8, 0.22, 12), lambert(0x2c3238)));
    base.position.y = -1.04;
    g.add(base);
    const post = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.56, 1.9, 12), lambert(spec.color)));
    g.add(post);
    const cap = cast(new THREE.Mesh(new THREE.SphereGeometry(0.58, 12, 8), lambert(spec.accent || 0xe8573f)));
    cap.position.y = 0.95;
    g.add(cap);
    const ring = cast(new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.07, 6, 18), lambert(0xffffff, { emissive: 0xffd75e, emissiveIntensity: 0.5 })));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.2;
    g.add(ring);
  }
  return g;
}

/** The teacup the landing ring is painted round: a big cup on a saucer. */
function buildTeacup(ring) {
  const g = new THREE.Group();
  const saucer = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.6, 0.16, 20), lambert(0xf4f7fb));
  saucer.position.y = 0.08;
  saucer.castShadow = true;
  g.add(saucer);
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.72, 1.15, 20), lambert(0xff7a18));
  cup.position.y = 0.72;
  cup.castShadow = true;
  g.add(cup);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.09, 6, 24), lambert(0xffd166));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 1.3;
  g.add(rim);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.1, 6, 16), lambert(0xff7a18));
  handle.position.set(1.15, 0.78, 0);
  g.add(handle);
  g.position.set(ring.x, ring.surface, ring.z);
  return g;
}

/** The floating target ring: a hoop on the water with a bright inner band. */
function buildRingMesh(ring) {
  const g = new THREE.Group();
  const hoop = new THREE.Mesh(
    new THREE.TorusGeometry(ring.radius, 0.16, 8, 40),
    new THREE.MeshLambertMaterial({ color: 0x2ec5c0, emissive: 0x0d6f74, emissiveIntensity: 0.6 })
  );
  hoop.rotation.x = Math.PI / 2;
  hoop.position.y = 0.06;
  g.add(hoop);
  const inner = new THREE.Mesh(
    new THREE.CircleGeometry(ring.radius - 0.14, 32),
    new THREE.MeshBasicMaterial({ color: 0xffd75e, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false })
  );
  inner.rotation.x = -Math.PI / 2;
  inner.position.y = 0.05;
  g.add(inner);
  const dot = new THREE.Mesh(
    new THREE.CircleGeometry(0.35, 16),
    new THREE.MeshBasicMaterial({ color: 0xffd75e, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false })
  );
  dot.rotation.x = -Math.PI / 2;
  dot.position.y = 0.06;
  g.add(dot);
  g.position.set(ring.x, ring.surface, ring.z);
  return g;
}

/** A hoop to fly through: two thin rings and a few spokes, so it reads at range. */
function buildGate(spec) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(spec.r || 2.8, 0.16, 8, 40), mat);
  hoop.rotation.y = Math.PI / 2;
  g.add(hoop);
  const inner = new THREE.Mesh(
    new THREE.TorusGeometry((spec.r || 2.8) - 0.34, 0.06, 6, 32),
    new THREE.MeshBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 0.7 })
  );
  inner.rotation.y = Math.PI / 2;
  g.add(inner);
  for (let i = 0; i < 4; i += 1) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, (spec.r || 2.8) * 2), mat);
    spoke.rotation.x = (i / 4) * Math.PI;
    g.add(spoke);
  }
  // the hoop's number, big and gold above the ring, so the order is never a guess
  const num = labelSprite(String((spec.index || 0) + 1), { color: '#1a1205', bg: '#ffd166', size: 2.2, round: true });
  num.position.set(0, (spec.r || 2.8) + 1.15, 0);
  g.add(num);
  // the next ring in the course wears a bright halo and a large arrow; the
  // runtime shows them on one ring at a time (updateRingGuides)
  const glow = new THREE.Mesh(
    new THREE.TorusGeometry((spec.r || 2.8) + 0.34, 0.16, 6, 44),
    new THREE.MeshBasicMaterial({ color: 0x7ce8b3, transparent: true, opacity: 0.95 })
  );
  glow.rotation.y = Math.PI / 2;
  glow.name = 'next-ring-glow';
  glow.visible = false;
  g.add(glow);
  const arrow = new THREE.Mesh(
    new THREE.ConeGeometry(0.8, 1.8, 4),
    new THREE.MeshBasicMaterial({ color: 0x7ce8b3 })
  );
  arrow.rotation.x = Math.PI;
  arrow.position.set(0, (spec.r || 2.8) + 2.55, 0);
  arrow.name = 'next-ring-arrow';
  arrow.visible = false;
  g.add(arrow);
  g.position.set(spec.x, spec.y || 7, spec.z);
  return g;
}

/** A floating buoy: a fat float, a band, and a flag so it reads on the water. */
function buildBuoy(spec, index) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.86, 0.52, 12), lambert(0xf4f7fb));
  body.castShadow = true;
  g.add(body);
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(0.75, 0.75, 0.16, 12),
    new THREE.MeshLambertMaterial({ color: index % 2 ? 0xff7a18 : 0x2ec5c0, emissive: index % 2 ? 0x8a3a00 : 0x0d6f74, emissiveIntensity: 0.6 })
  );
  band.position.y = 0.12;
  g.add(band);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.5, 6), lambert(0xdfe8ef));
  pole.position.y = 0.95;
  g.add(pole);
  const flag = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.3, 0.04), new THREE.MeshBasicMaterial({ color: 0xffd166 }));
  flag.position.set(0.3, 1.55, 0);
  g.add(flag);
  const num = new THREE.Mesh(new THREE.CircleGeometry(0.3, 16), new THREE.MeshBasicMaterial({ color: 0x0c1217 }));
  num.rotation.x = -Math.PI / 2;
  num.position.y = 0.28;
  g.add(num);
  g.position.set(spec.x, -0.1, spec.z);
  return g;
}

/** The landing pad: a painted disc with a bright rim. */
function buildPad(spec) {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(spec.r || 3.6, spec.r || 3.6, 0.08, 28),
    new THREE.MeshBasicMaterial({ color: 0x1c2b1a })
  );
  disc.position.y = 0.05;
  g.add(disc);
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry((spec.r || 3.6) - 0.2, 0.13, 6, 40),
    new THREE.MeshBasicMaterial({ color: 0x7ce8b3 })
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.1;
  g.add(rim);
  const cross = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.02, 3), new THREE.MeshBasicMaterial({ color: 0x7ce8b3 }));
  cross.position.y = 0.1;
  g.add(cross);
  // the landing label floats over the pad so the zone is marked, not guessed
  const label = labelSprite('LAND HERE', { color: '#7ce8b3', bg: '#0a1810', size: 1.5 });
  label.scale.set(5.4, 1.75, 1);
  label.position.set(0, 2.6, 0);
  g.add(label);
  g.position.set(spec.x, spec.y || 0, spec.z);
  return g;
}

/**
 * The arena floor: a painted apron with a bright rim and a ring of short posts.
 * It is what tells the player, from the sling, that this patch of the level is
 * a challenge and not the street they were just playing. It is drawn flat on
 * the ground and costs eight meshes, so it can be added to every layout.
 */
function buildArenaFloor(def) {
  const at = (def.layout && def.layout.at) || { x: 0, z: 0 };
  const r = (def.layout && def.layout.arenaR) || 11;
  const g = new THREE.Group();
  const apron = new THREE.Mesh(
    new THREE.CircleGeometry(r, 40),
    new THREE.MeshBasicMaterial({ color: 0x141b22, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false })
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = 0.035;
  g.add(apron);
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(r - 0.25, 0.16, 6, 48),
    new THREE.MeshBasicMaterial({ color: 0xffb02e })
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.05;
  g.add(rim);
  // six posts round the rim, each with a lit cap, so the edge reads in the dark
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.1, 8), lambert(0x2c3238));
    post.position.set(Math.cos(a) * (r - 0.25), 0.55, Math.sin(a) * (r - 0.25));
    post.castShadow = true;
    g.add(post);
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffd166 })
    );
    cap.position.set(post.position.x, 1.16, post.position.z);
    g.add(cap);
  }
  g.position.set(at.x, 0, at.z);
  return g;
}

/** The pinball bonus zone: a painted circle on the street. */
function buildZone(zone) {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(zone.r, 36),
    new THREE.MeshBasicMaterial({ color: 0xffb02e, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })
  );
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.08;
  g.add(disc);
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(zone.r - 0.12, 0.1, 6, 40),
    new THREE.MeshBasicMaterial({ color: 0xffd166 })
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.09;
  g.add(rim);
  g.position.set(zone.x, zone.y || 0, zone.z);
  return g;
}

/**
 * The patch of level a challenge needs clear: the arena circle, the sweep of
 * every arena prop, and for a bowling lane the whole corridor from the sling to
 * the pins. `clears(x, y, z)` is true for anything inside it. Shared by the
 * renderer (which also hides the meshes) and the headless arena spawn (which
 * only has colliders), so a challenge never starts on top of the roadworks
 * chain or a bench that the real game would have cleared away.
 */
export function challengeClearZone(def, props = []) {
  const layout = (def && def.layout) || {};
  const at = layout.at;
  if (!at) return null;
  const r = (layout.arenaR || 11) + 2;
  // every arena prop gets a small clear apron of its own, even when it sits
  // outside the centre circle (the hidden hunt panels do)
  const spots = [];
  for (const p of props) {
    if (!p.challenge) continue;
    const home = p.home && p.home.pos ? p.home.pos : p.body.translation();
    const reach = p.challengeTag === 'bumper' ? 2.6 : p.challengeTag === 'pin' ? 2.4 : 2.0;
    spots.push({ x: home.x, z: home.z, reach });
  }
  // a bowling lane is a corridor, not a circle: the whole run from the sling to
  // the pins is swept of decor so the body has a clean run at the rack
  let lane = null;
  if (layout.type === 'pins') {
    const s = layout.pinScale || 1;
    const sling = (CONFIG.launch.levelSling && CONFIG.launch.levelSling[def.level]) || CONFIG.launch.origin;
    lane = {
      x0: Math.min(sling.x, at.x) - 3,
      x1: at.x + 5.5 * s,
      z: at.z,
      half: 2.4 * s + 1.3,
    };
  }
  const clears = (x, y, z) => {
    if (y > 5.5) return false;
    if (Math.hypot(x - at.x, z - at.z) <= r) return true;
    if (lane && x >= lane.x0 && x <= lane.x1 && Math.abs(z - lane.z) <= lane.half) return true;
    for (const spot of spots) if (Math.hypot(x - spot.x, z - spot.z) <= spot.reach) return true;
    return false;
  };
  return { at, clears };
}

/**
 * Turn off the colliders of the level's own loose furniture inside a challenge
 * area and mark the props so the renderer hides them. Challenge props and
 * traffic are left alone: traffic is parked by closeLevelForChallenge.
 */
export function clearChallengeArea(level, def) {
  const zone = challengeClearZone(def, level.props);
  if (!zone) return [];
  const cleared = [];
  for (const prop of level.props) {
    if (prop.challenge || prop.traffic) continue;
    const h = prop.home && prop.home.pos;
    if (!h || !zone.clears(h.x, h.y, h.z)) continue;
    prop.arenaCleared = true;
    for (const collider of prop.colliders || []) collider.setEnabled(false);
    cleared.push(prop);
  }
  return cleared;
}

/**
 * Put a challenge's props into a live world. Returns the props it added and the
 * ring marker, if the challenge has one. `register` is how main.js tells its
 * collision router about the new colliders; without it the props are still
 * solid and still score, they just do not route contacts.
 */
export function spawnChallengeArena({
  RAPIER, world, level, scene, propMeshes, def, register = null, visuals = true,
}) {
  const props = [];
  for (const spec of arenaSpecs(def)) {
    const desc = spec.fixed ? RAPIER.RigidBodyDesc.fixed() : RAPIER.RigidBodyDesc.dynamic();
    desc.setTranslation(spec.pos.x, spec.pos.y, spec.pos.z);
    if (!spec.fixed) {
      desc.setLinearDamping(0.05).setAngularDamping(0.35).setCcdEnabled(true);
    }
    const body = world.createRigidBody(desc);

    let desc2;
    if (spec.shape === 'cylinder') {
      desc2 = RAPIER.ColliderDesc.cylinder(spec.halfHeight, spec.radius);
    } else {
      desc2 = RAPIER.ColliderDesc.cuboid(spec.half.x, spec.half.y, spec.half.z);
    }
    // A target panel is drawn above the middle of its post, so its collider has
    // to sit there too: the panel the player can see is the panel they can hit.
    // Every other prop has its main collider at the body origin.
    const mainOffset = (spec.parts && spec.parts.panel && spec.parts.panel.offset) || { x: 0, y: 0, z: 0 };
    desc2.setTranslation(mainOffset.x, mainOffset.y, mainOffset.z);
    const collider = world.createCollider(
      desc2
        .setDensity(spec.density)
        .setFriction(spec.friction)
        .setRestitution(spec.restitution)
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
      body
    );

    // extra colliders, for props that need a foot to stand on
    const colliders = [collider];
    for (const extra of spec.extras || []) {
      const c = world.createCollider(
        RAPIER.ColliderDesc.cuboid(extra.half.x, extra.half.y, extra.half.z)
          .setTranslation(extra.offset.x, extra.offset.y, extra.offset.z)
          .setDensity(extra.density || spec.density)
          .setFriction(extra.friction ?? spec.friction)
          .setRestitution(extra.restitution ?? spec.restitution)
          .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
        body
      );
      colliders.push(c);
    }

    const prop = {
      id: spec.id,
      type: spec.type,
      name: spec.name,
      body,
      colliders,
      boxes: [{ offset: { ...mainOffset }, half: spec.half }],
      color: spec.color,
      half: spec.half,
      radius: spec.radius || 0,
      halfHeight: spec.halfHeight || 0,
      shape: spec.shape,
      kinetic: spec.fixed === true,
      explosive: spec.explosive === true,
      armed: spec.explosive === true,
      boomKind: spec.boomKind || 'crate',
      bonus: 0,
      breakable: null,
      ad: 0,
      hits: 0,
      lastHit: -99,
      prev: { x: spec.pos.x, y: spec.pos.y, z: spec.pos.z },
      home: { pos: { ...spec.pos }, rot: { x: 0, y: 0, z: 0, w: 1 } },
      challenge: spec,
      challengeTag: spec.tag,
      stationary: spec.fixed === true,
    };
    level.props.push(prop);

    if (visuals && scene && propMeshes) {
      const group = keep(new THREE.Group());
      group.userData.propId = prop.id;
      group.add(buildPropMesh(spec));
      // Target Hunt: every panel is lit from launch — a halo round the panel,
      // a colour-coded beacon and its point value so the target is unmissable.
      if (spec.tag === 'target') {
        const tag = spec.target || 'plain';
        const colour = tag === 'hidden' ? 0xc084fc : tag === 'bonus' ? 0xffd166 : 0x7ce8b3;
        const halo = new THREE.Mesh(
          new THREE.TorusGeometry(0.82, 0.065, 6, 30),
          new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.95 })
        );
        halo.rotation.y = Math.PI / 2;
        halo.position.set(-0.16, (spec.parts && spec.parts.panel && spec.parts.panel.offset.y) || 0.62, 0);
        halo.name = 'target-halo';
        group.add(halo);
        const beacon = buildBeacon(colour, spec.target ? 1.55 : 1.35);
        beacon.position.set(0, 2.15, 0);
        group.add(beacon);
        // every panel wears its value, big and readable from the sling
        const pts = spec.target ? (TARGET_POINTS[tag] ?? TARGET_POINTS.plain) : 1;
        const bg = tag === 'bonus' ? '#ffd166' : tag === 'hidden' ? '#c4b5fd' : '#7ce8b3';
        const label = labelSprite(spec.target ? `+${pts} PTS` : '+1 TARGET', { color: '#1a1205', bg, size: 1.4 });
        label.position.set(0, 3.15, 0);
        label.name = 'target-label';
        group.add(label);
      }
      // Explosive Frenzy: every barrel wears a hazard beacon; the core barrel
      // gets the tall gold one so the first hit is obvious.
      if (spec.tag === 'barrel') {
        const core = spec.id === 'frenzy-barrel-core';
        const beacon = buildBeacon(core ? 0xffd166 : 0xff7a18, core ? 2.0 : 1.35);
        beacon.position.set(0, core ? 2.0 : 1.7, 0);
        group.add(beacon);
        if (core) {
          const start = labelSprite('START', { color: '#241505', bg: '#ffd166', size: 0.78 });
          start.position.set(0, 3.15, 0);
          group.add(start);
        }
      }
      group.position.set(spec.pos.x, spec.pos.y, spec.pos.z);
      scene.add(group);
      propMeshes.set(prop.id, group);
    }
    if (register) for (const c of colliders) register(c.handle, prop);
    props.push(prop);
  }

  // A long painted lane running from the sling to the pins, so the player can
  // see where the pins are from the launch pad. It is built as flat boxes rather
  // than planes: a decal lying on the road can vanish under the road's own
  // markings, and this has to be readable. The lane runs along +x, the way the
  // pin triangle points, and widens with the oversized carnival pins.
  if (def.layout && def.layout.type === 'pins' && visuals && scene) {
    const at = def.layout.at;
    const s = def.layout.pinScale || 1;
    const startX = -14;
    const endX = at.x + 1.6 * s;
    const len = Math.max(12, endX - startX);
    const midX = (startX + endX) / 2;
    const width = 4.8 * s;
    const lane = keep(new THREE.Group());
    const amber = new THREE.MeshBasicMaterial({ color: 0xffd166 });
    const tarmac = new THREE.MeshBasicMaterial({ color: 0x33281a });
    const red = new THREE.MeshBasicMaterial({ color: 0xe8573f });
    const strip = new THREE.Mesh(new THREE.BoxGeometry(len, 0.03, width), tarmac);
    strip.position.set(midX, 0.045, at.z);
    lane.add(strip);
    for (const side of [-1, 1]) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(len, 0.05, 0.28), amber);
      line.position.set(midX, 0.05, at.z + side * (width / 2 - 0.22));
      lane.add(line);
    }
    // centre dashes with arrow heads pointing at the pins
    for (let x = startX + 3; x < at.x - 3; x += 3.2) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.05, 0.26), amber);
      dash.position.set(x, 0.05, at.z);
      lane.add(dash);
    }
    // the foul line just in front of the head pin
    const foul = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.055, width - 0.3), red);
    foul.position.set(at.x - 2.3 * s, 0.055, at.z);
    lane.add(foul);
    // a gold arrow and beacon over the pin deck, so the target reads from the sling
    const laneArrow = new THREE.Mesh(new THREE.ConeGeometry(0.8, 1.8, 4), amber);
    laneArrow.rotation.z = -Math.PI / 2;
    laneArrow.position.set(at.x - 3.4 * s, 3.5, at.z);
    lane.add(laneArrow);
    const deckBeacon = buildBeacon(0xffd166, 1.6);
    deckBeacon.position.set(at.x, 4.2, at.z);
    lane.add(deckBeacon);
    const deckLabel = labelSprite('PINS', { color: '#241505', bg: '#ffd166', size: 1.05 });
    deckLabel.position.set(at.x, 5.4, at.z);
    lane.add(deckLabel);
    scene.add(lane);
  }

  // the painted arena, so the challenge reads as its own place on the level
  if (def.layout && visuals && scene) scene.add(keep(buildArenaFloor(def)));

  const ring = ringSpec(def);
  let ringMesh = null;
  if (ring && visuals && scene) {
    ringMesh = keep(buildRingMesh(ring));
    scene.add(ringMesh);
    // a landing ring on dry land can carry the thing it is named after
    if (def.layout && def.layout.cup) scene.add(keep(buildTeacup(ring)));
  }

  // the non-solid parts: gates to fly through, buoys to touch, pads to land on
  const markers = markerSpecs(def).map((spec) => {
    let mesh = null;
    if (visuals && scene) {
      mesh = spec.kind === 'ring' ? buildGate(spec) : spec.kind === 'buoy' ? buildBuoy(spec, spec.index || 0) : buildPad(spec);
      scene.add(keep(mesh));
    }
    return { ...spec, mesh, baseY: mesh ? mesh.position.y : (spec.y || 0), hit: false };
  });

  // the air guide: a dashed line from hoop to hoop down to the landing pad,
  // so a flight course reads as one line from the sling
  if (visuals && scene) {
    const rings = markers.filter((m) => m.kind === 'ring');
    const pad = markers.find((m) => m.kind === 'pad');
    if (rings.length && pad) {
      const pts = rings.map((m) => new THREE.Vector3(m.x, m.y || 7, m.z));
      pts.push(new THREE.Vector3(pad.x, (pad.y || 0) + 2.6, pad.z));
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(
        geo,
        new THREE.LineDashedMaterial({ color: 0xfff3c4, dashSize: 1.2, gapSize: 0.8, transparent: true, opacity: 0.8 })
      );
      line.computeLineDistances();
      line.name = 'air-guide';
      line.userData.challengeKeep = true;
      scene.add(line);
    }
  }

  const zone = zoneSpec(def);
  if (zone && visuals && scene) scene.add(keep(buildZone(zone)));

  // the arena needs its own patch of ground clear before the first physics step:
  // otherwise the roadworks chain sits inside the bowling rack and a pin falls
  // on its own before anyone has thrown. The renderer hides the meshes later.
  clearChallengeArea(level, def);

  return { props, ring, ringMesh, markers, zone };
}
