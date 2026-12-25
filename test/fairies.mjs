// The theme park's fairies: built, moving, hittable, and recoverable. The check
// builds the flock without a renderer, so it proves the module's own maths
// (lanes, motion, swept hit test, respawn) rather than what a screen shows.

let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); };

const { createFairies } = await import('../src/fairies.js');
const { LEVEL_COMBOS } = await import('../src/combos.js');

// --- the flock is built, and every fairy has a lane and a pair of wings -----------
const scene = { add() {} };
const flock = createFairies(scene, { count: 5, points: 1200, lowPower: true });
ok(flock.fairies.length === 5, 'five fairies were built');
ok(flock.fairies.every((f) => f.lane && f.lane.id), 'every fairy has a named lane to fly');
ok(flock.fairies.every((f) => f.wings.length === 2), 'every fairy has a pair of animated wings');
ok(flock.fairies.every((f) => f.mesh.visible && f.state === 'fly'), 'every fairy starts flying');

// --- they fly: always moving, never below the crowd, never past the fence --------
{
  let minY = Infinity;
  let maxY = -Infinity;
  let maxR = 0;
  let bad = 0;
  const seen = new Set();
  for (let i = 0; i < 1200; i += 1) {
    flock.update(1 / 60);
    for (const f of flock.fairies) {
      const p = f.mesh.position;
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) bad += 1;
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
      maxR = Math.max(maxR, Math.hypot(p.x - 80, p.z));
      seen.add(`${p.x.toFixed(1)},${p.z.toFixed(1)}`);
    }
  }
  ok(bad === 0, 'no fairy ever reaches a NaN position');
  ok(minY >= 3, `fairies stay above the visitors (lowest ${minY.toFixed(2)} m)`);
  ok(maxY >= 8, `some fairies fly high enough to read against the sky (highest ${maxY.toFixed(2)} m)`);
  ok(maxR <= 110, `every fairy stays inside the fence (furthest ${maxR.toFixed(1)} m)`);
  ok(seen.size > 200, 'the flock covers ground instead of hovering');
}

// --- nothing hovers: one frame moves every fairy, wings included ------------------
{
  const before = flock.fairies.map((f) => f.mesh.position.clone());
  const flap = flock.fairies.map((f) => f.wings[0].pivot.rotation.z);
  flock.update(1 / 60);
  ok(flock.fairies.every((f, i) => f.mesh.position.distanceTo(before[i]) > 0.01), 'every fairy moves each frame');
  ok(flock.fairies.some((f, i) => Math.abs(f.wings[0].pivot.rotation.z - flap[i]) > 0.001), 'the wings beat');
}

// --- a body sweeping through a fairy registers exactly one hit -------------------
const target = flock.fairies[0];
const at = target.mesh.position.clone();
let pos = { x: at.x - 1.2, y: at.y, z: at.z };
const ragdoll = { parts: [{ body: { translation: () => pos } }] };
flock.checkHits(ragdoll);                   // first sample: nothing to sweep yet
pos = { x: at.x, y: at.y, z: at.z };
const hits = flock.checkHits(ragdoll);
ok(hits.length === 1, 'a fast body through a fairy registers exactly one hit');
ok(hits[0] && hits[0].fairy === target, 'the hit names the fairy that was struck');
ok(hits[0] && hits[0].points === 1200, 'the hit carries the score value the level set');
ok(target.state === 'hit', 'the struck fairy reacts instead of flying on');
ok(flock.checkHits(ragdoll).length === 0, 'the same fairy cannot be paid for twice while it recovers');

// --- and comes back on its lane ------------------------------------------------
{
  for (let i = 0; i < 600; i += 1) flock.update(1 / 60);
  ok(target.state === 'fly', 'the fairy comes back instead of leaving the park short');
  ok(target.mesh.visible === true, 'it is visible again');
  ok(target.mesh.position.y >= 3, 'it comes back in the air, not on the ground');
}

// --- a teleport is not a hit ---------------------------------------------------
{
  const f = flock.fairies[1];
  const c = f.mesh.position.clone();
  let p = { x: c.x - 40, y: c.y, z: c.z };
  const rig = { parts: [{ body: { translation: () => p } }] };
  flock.checkHits(rig);
  p = { x: c.x, y: c.y, z: c.z };
  ok(flock.checkHits(rig).length === 0, 'a 40 m teleport through a fairy is not a hit');
}

// --- reset puts the whole flock back in the air -------------------------------
flock.reset();
ok(flock.fairies.every((f) => f.state === 'fly' && f.mesh.visible), 'reset puts every fairy back in the air');

// --- the park pays for the new move --------------------------------------------
{
  const park = LEVEL_COMBOS.themepark || [];
  ok(park.some((c) => c.types.includes('fairy')), 'the theme park has a recipe that asks for a fairy');
}

console.log(`fairies: ${flock.fairies.length} lanes, ${flock.trail ? 'sparkle trail on' : 'no trail'}`);

if (failures) {
  console.log(`FAILED: ${failures} fairy check(s)`);
  process.exit(1);
}
console.log('OK: the fairies fly their lanes, take one honest hit and come back');
