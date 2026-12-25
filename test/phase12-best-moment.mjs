// Phase 12 — Replay: show how the stunt happened.
//
// The replay already records transforms, a velocity channel and timestamped
// events. This phase adds one short "best moment" view read from that same
// clip. The tests check:
//   - the selector's rules (spend -> fresh impact, rebound, ride exit, moving
//     prop, big-impact fallback, cosmetic and resting-contact filters, hide
//     when there is no moment or not enough history);
//   - the three-quarter view and the blocked-view fallback;
//   - normal-speed voice gating (no overlap while scrubbing);
//   - real recorded runs for a cart chain, a water landing, a coaster exit and
//     a very short uneventful run, and that the short view agrees with the full
//     replay at every shared time.
// Run with: node test/phase12-best-moment.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { aimSpeed, aimDirection, launchDrag, pouchOrigin, launchScale } from '../src/aim.js';
import { createThemeParkLevel } from '../src/themepark.js';
import {
  BEST_MOMENT,
  REPLAY_VOICE_GAP_MS,
  createReplayRecorder,
  collectReplayImpacts,
  eventsInBestWindow,
  findBestMoment,
  replayFrameAt,
  replayPoseAt,
  replayVoiceAllowed,
  bestMomentView,
} from '../src/replay.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const main = read('src/main.js');
const replaySrc = read('src/replay.js');
const hudSrc = read('src/hud.js');
const cssSrc = read('style.css');

let checks = 0;
let failures = 0;
function ok(cond, msg, extra = '') {
  checks += 1;
  if (!cond) {
    failures += 1;
    console.log(`  FAIL: ${msg}${extra ? ` (${extra})` : ''}`);
  }
}
function near(a, b, eps, msg) {
  ok(Math.abs(a - b) <= eps, msg, `got ${a}, want ${b} ± ${eps}`);
}
function eq(a, b, msg) {
  ok(a === b, msg, `got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
}
function section(src, start, end) {
  const a = src.indexOf(start);
  if (a < 0) return '';
  const b = src.indexOf(end, a + start.length);
  return b < 0 ? src.slice(a) : src.slice(a, b);
}

/* ------------------------------------------------------ synthetic clip builder */

const HZ = 20;

/**
 * A clip with one focused subject that travels along x at `speed`, an optional
 * moving prop subject, a velocity channel and the events given. Times are in
 * clip seconds.
 */
function makeClip({ duration = 6, speed = 6, events = [], mover = null, vel = null } = {}) {
  const frames = Math.max(2, Math.round(duration * HZ) + 1);
  const times = new Float32Array(frames);
  for (let f = 0; f < frames; f += 1) times[f] = (f / (frames - 1)) * duration;
  const data = new Float32Array(frames * 7);
  const focus = { kind: 'part', live: true, data, mesh: { visible: true }, vis: new Uint8Array(frames).fill(1) };
  for (let f = 0; f < frames; f += 1) {
    const t = times[f];
    const o = f * 7;
    data[o] = t * speed;
    data[o + 1] = 2 + Math.sin(t) * 0.2;
    data[o + 2] = 0;
    data[o + 6] = 1;
  }
  const subjects = [focus];
  if (mover) {
    const md = new Float32Array(frames * 7);
    const sub = { kind: 'prop', live: true, data: md, mesh: { visible: true }, vis: new Uint8Array(frames).fill(1) };
    for (let f = 0; f < frames; f += 1) {
      const t = times[f];
      const o = f * 7;
      md[o] = mover.x + Math.max(0, t - (mover.start ?? 1.5)) * (mover.vx ?? 1.5);
      md[o + 1] = mover.y ?? 1;
      md[o + 2] = mover.z ?? 0;
      md[o + 6] = 1;
    }
    subjects.push(sub);
  }
  const velocity = new Float32Array(frames * 3);
  for (let f = 0; f < frames; f += 1) {
    const t = times[f];
    const v = typeof vel === 'function' ? vel(t) : (vel || { x: speed, y: 0, z: 0 });
    velocity[f * 3] = v.x || 0;
    velocity[f * 3 + 1] = v.y || 0;
    velocity[f * 3 + 2] = v.z || 0;
  }
  const list = events.map((ev) => ({
    f: Math.max(0, Math.min(frames - 1, Math.round((ev.t / duration) * (frames - 1)))),
    ...ev,
  }));
  return {
    meta: { level: 'test', turn: 1 },
    frames,
    times,
    duration,
    subjects,
    focus,
    events: list,
    vel: velocity,
    score: new Int32Array(frames),
    mult: new Uint8Array(frames),
    live: subjects.length,
    bytes: 1024,
  };
}

const hit = (t, type, kind, extra = {}) => ({
  t, type, kind, speed: 6, dmg: 10, points: 100, x: 5, y: 1.5, z: 0, ...extra,
});

/* ---------------------------------------------------------- selector rules */

console.log('1. best moment selection rules');
{
  // spend -> fresh impact; cosmetic fx, weak touch and a repeated resting
  // contact on the same prop do not steal the choice
  const clip = makeClip({
    duration: 8,
    events: [
      { t: 0.4, type: 'launch', power: 0.5, speed: 14 },
      { t: 0.9, type: 'fx', fn: 'impact', x: 2, y: 1, z: 0 },
      { t: 1.5, type: 'spend', id: 'ouch-spend', use: 1, kind: 'lunge', x: 1, y: 1, z: 0 },
      { t: 1.6, type: 'floater', text: '-1 OUCH', x: 0.5, y: 0.5, kind: 'spend' },
      { t: 1.9, type: 'crate', kind: 'prop', type: 'crate', speed: 1.2, dmg: 2, points: 0, x: 4, y: 1, z: 0 },
      { t: 2.1, type: 'crate', kind: 'prop', type: 'crate', speed: 7.5, dmg: 12, points: 480, x: 4.2, y: 1.1, z: 0 },
      { t: 2.25, type: 'crate', kind: 'prop', type: 'crate', speed: 6.9, dmg: 10, points: 0, x: 4.2, y: 1.1, z: 0 },
      { t: 2.7, type: 'chain', x: 5, y: 1, z: 0, points: 60 },
    ],
  });
  const best = findBestMoment(clip);
  ok(best && best.id === 'spend-impact', 'a spend followed by a fresh impact wins', JSON.stringify(best));
  if (best) {
    near(best.anchorT, 1.5, 1e-6, 'anchor is the OUCH spend');
    near(best.consequenceT, 2.1, 1e-6, 'consequence is the first fresh impact (weak and resting contacts skipped)');
    near(best.start, 0.3, 1e-6, 'starts 1.2 s before the spend');
    near(best.end, 3.9, 1e-6, 'ends 1.8 s after the consequence');
    ok(best.cause && Math.abs(best.cause.x - 4.2) < 1e-6, 'the cause keeps the recorded impact position');
    eq(best.consequence.type, 'crate', 'the consequence keeps the recorded event type');
  }
  // the same seen through the old floater-only marker
  const legacy = makeClip({
    duration: 6,
    events: [
      { t: 1.0, type: 'floater', text: '-1 OUCH', kind: 'spend', x: 0.5, y: 0.5 },
      { t: 1.7, type: 'glass', x: 6, y: 1, z: 0, shards: 8 },
    ],
  });
  const old = findBestMoment(legacy);
  ok(old && old.id === 'spend-impact' && old.consequence.type === 'glass', 'older clips with only the -1 OUCH word still qualify');
  const win = eventsInBestWindow(clip, best.start, best.end);
  ok(win.some((ev) => ev.type === 'spend') && win.some((ev) => ev.type === 'floater' && ev.kind === 'spend')
    && win.some((ev) => ev.type === 'crate' && ev.speed === 7.5) && win.some((ev) => ev.type === 'chain'),
    'the short window holds the spend word, the fresh hit and the chain');
}
{
  // cosmetic effects and weak touches never make a moment
  const quiet = makeClip({
    duration: 6,
    events: [
      { t: 0.2, type: 'fx', fn: 'impact', x: 1, y: 1, z: 0, rank: 1 },
      { t: 0.5, type: 'floater', text: '+10', x: 0.5, y: 0.4, kind: 'score' },
      { t: 0.8, type: 'beat', kind: 'distance', points: 10, mult: 1, x: 1, y: 1, z: 0 },
      { t: 1.0, type: 'notice', text: 'NICE', tone: 'combo' },
      hit(1.6, 'crate', 'prop', { speed: 1.1, dmg: 1, points: 0 }),
    ],
  });
  eq(findBestMoment(quiet), null, 'cosmetic particles and weak touches give no best moment');
  // repeated resting contacts on one prop: same thing every 0.3 s, no change
  const resting = makeClip({
    duration: 6,
    events: [1.0, 1.3, 1.6, 1.9, 2.2].map((t) => hit(t, 'bench', 'prop', { speed: 3.2, dmg: 4, points: 0 })),
  });
  eq(findBestMoment(resting), null, 'repeated resting contacts are ignored');
  ok(collectReplayImpacts(resting).length === 1, 'repeated resting contacts collapse to one fresh contact');
}
{
  // a missed ride that became a second launch: the recorded rebound marker
  const clip = makeClip({
    duration: 9,
    events: [
      hit(2.0, 'luggageScale', 'prop', { speed: 14, dmg: 10, points: 0, x: 9, y: 3, z: 1 }),
      { t: 2.05, type: 'rebound', id: 'miss-rebound', hSpeed: 6.2, vSpeed: 2.8, angle: 0.2, x: 9, y: 3, z: 1 },
      hit(4.1, 'ground', 'landing', { type: 'ground', surface: 'ground', name: 'GROUND', speed: 8.5, dmg: 9, points: 40, x: 12, y: 0.2, z: 4 }),
    ],
  });
  const best = findBestMoment(clip);
  ok(best && best.id === 'rebound', 'a missed ride that became a second launch is chosen', JSON.stringify(best));
  if (best) {
    near(best.anchorT, 2.05, 1e-6, 'rebound anchor is the recorded launch');
    near(best.consequenceT, 4.1, 1e-6, 'consequence is the next landing');
    near(best.start, 0.85, 1e-6, 'starts 1.2 s before the rebound');
    near(best.end, 5.9, 1e-6, 'ends 1.8 s after the landing');
  }
  // rebound with no following impact still shows the low arc
  const short = makeClip({ duration: 5, events: [{ t: 2.0, type: 'rebound', id: 'miss-rebound', hSpeed: 5.5, vSpeed: 2.4, x: 3, y: 2, z: 0 }] });
  const arc = findBestMoment(short);
  ok(arc && arc.id === 'rebound' && Math.abs(arc.consequenceT - 2.5) < 1e-6, 'a rebound without a landing still gives a short arc');
}
{
  // coaster exit: a moving car let go of the flyer
  const clip = makeClip({
    duration: 6,
    events: [
      { t: 3.0, type: 'seat', id: 'ride-exit', ride: 'BIG COASTER', kind: 'coaster', x: 8, y: 4, z: 1 },
      hit(4.2, 'ground', 'landing', { type: 'ground', surface: 'ground', name: 'GROUND', speed: 1.0, dmg: 20, points: 0 }),
    ],
  });
  const best = findBestMoment(clip);
  ok(best && best.id === 'ride-exit', 'a coaster exit is chosen as a moving-prop change', JSON.stringify(best));
  if (best) {
    near(best.anchorT, 3.0, 1e-6, 'exit anchor');
    near(best.start, 1.8, 1e-6, 'starts 1.2 s before the exit');
    near(best.end, 6.0, 1e-6, 'end clamps to the recording');
  }
}
{
  // moving prop changed the outcome: a moving prop hit plus a follow-up
  const clip = makeClip({
    duration: 7,
    speed: 5,
    mover: { x: 3, y: 1, z: 0, start: 1.0, vx: 2.4 },
    events: [
      hit(2.0, 'crate', 'prop', { speed: 7, dmg: 9, points: 180, x: 5, y: 1, z: 0 }),
      hit(2.5, 'crate2', 'prop', { speed: 5, dmg: 5, points: 90, x: 6, y: 1, z: 0 }),
    ],
  });
  const best = findBestMoment(clip);
  ok(best && best.id === 'moving-prop', 'a moving prop changed the outcome', JSON.stringify(best));
  if (best) {
    near(best.anchorT, 2.0, 1e-6, 'anchor is the prop hit');
    near(best.consequenceT, 2.5, 1e-6, 'consequence is the follow-up impact');
    near(best.start, 0.8, 1e-6, 'starts 1.2 s before the hit');
    near(best.end, 4.3, 1e-6, 'ends 1.8 s after the follow-up');
  }
}
{
  // fallback: a large isolated impact
  const clip = makeClip({
    duration: 5,
    events: [
      hit(2.0, 'crate', 'prop', { speed: 10, dmg: 22, points: 420, x: 6, y: 1, z: 0 }),
      { t: 2.0, type: 'crate', x: 6, y: 1, z: 0, points: 420 },
    ],
  });
  const best = findBestMoment(clip);
  ok(best && best.id === 'big-impact', 'a large isolated impact is the fallback', JSON.stringify(best));
  if (best) {
    near(best.start, 0.8, 1e-6, 'fallback starts 1.2 s before the impact');
    near(best.end, 3.8, 1e-6, 'fallback ends 1.8 s after the impact');
  }
  ok(collectReplayImpacts(clip).length === 1, 'the hit and its destroy record are one contact');
}
{
  // clamping and hiding
  const edge = makeClip({
    duration: 3,
    events: [
      { t: 0.4, type: 'spend', id: 'ouch-spend', use: 1, kind: 'lunge', x: 1, y: 1, z: 0 },
      hit(0.8, 'crate', 'prop', { speed: 6, points: 50 }),
    ],
  });
  const best = findBestMoment(edge);
  ok(best && best.start === 0 && Math.abs(best.end - 2.6) < 1e-6, 'window clamps to the recording start', JSON.stringify(best));
  const short = makeClip({ duration: 1.7, events: [{ t: 0.3, type: 'spend', id: 'ouch-spend', use: 1 }, hit(0.7, 'crate', 'prop', { speed: 8 })] });
  eq(findBestMoment(short), null, 'a clip shorter than the minimum history hides the control');
  eq(findBestMoment(makeClip({ duration: 5, events: [] })), null, 'an uneventful clip hides the control');
  eq(findBestMoment(null), null, 'no clip means no control');
  eq(BEST_MOMENT.minClip, 2.0, 'the minimum history is 2.0 s');
}

/* ------------------------------------------------------------ three-quarter view */

console.log('2. three-quarter view and fallback');
{
  const clip = makeClip({
    duration: 6,
    speed: 6,
    events: [
      { t: 1.0, type: 'spend', id: 'ouch-spend', use: 1 },
      hit(1.6, 'crate', 'prop', { speed: 7, points: 100, x: 10.0, y: 2.1, z: 0.4 }),
    ],
  });
  const best = findBestMoment(clip);
  const view = bestMomentView(clip, best, 0, null);
  ok(view && Number.isFinite(view.yaw) && Number.isFinite(view.pitch) && view.dist >= 4.4, 'a readable view is produced');
  if (view) {
    const travel = 0; // recording travels along +x
    const off = Math.abs(Math.atan2(Math.sin(view.yaw - travel), Math.cos(view.yaw - travel)));
    ok(off > 0.4 && off < 1.3, 'the camera sits at a three-quarter angle off the travel line', `off ${off.toFixed(3)}`);
    near(view.pitch, 0.42, 1e-6, 'a slightly raised eye line');
    ok(view.target.x > clip.focus.data[0] && view.target.z < 3, 'the pivot sits between the flyer and the cause');
  }
  // all blocked -> null, so the studio keeps the captured view
  const blocked = bestMomentView(clip, best, 0, () => false);
  eq(blocked, null, 'every blocked candidate falls back to the captured view');
  // first candidate blocked -> another clear angle is used
  const firstPos = view ? {
    x: view.target.x - Math.cos(view.yaw) * view.dist * Math.cos(view.pitch),
    z: view.target.z - Math.sin(view.yaw) * view.dist * Math.cos(view.pitch),
  } : null;
  let calls = 0;
  const probe = (from) => {
    calls += 1;
    if (firstPos && Math.hypot(from.x - firstPos.x, from.z - firstPos.z) < 0.05) return false;
    return true;
  };
  const second = bestMomentView(clip, best, 0, probe);
  ok(second && view && Math.abs(second.yaw - view.yaw) > 1e-3, 'a blocked angle is skipped for the next clear three-quarter view');
  ok(calls > 3, 'the probe is asked about the flyer, the cause and the pivot');
}

/* ------------------------------------------------------------------ voice gating */

console.log('3. gag voice: normal speed only, no overlap');
{
  ok(replayVoiceAllowed({ speed: 1, gapMs: 5000 }) === true, 'normal speed with a quiet gap speaks');
  ok(replayVoiceAllowed({ speed: 2, gapMs: 5000 }) === false, 'fast playback does not speak');
  ok(replayVoiceAllowed({ speed: 0.5, gapMs: 5000 }) === false, 'slow motion does not speak');
  ok(replayVoiceAllowed({ speed: 1, gapMs: 120 }) === false, 'a second voice inside the gap is suppressed');
  ok(replayVoiceAllowed({ speed: 1, gapMs: REPLAY_VOICE_GAP_MS }) === true, 'the gap boundary allows the next voice');
  ok(replayVoiceAllowed({ speed: 1, gapMs: 5000, scrubbing: true }) === false, 'scrubbing never speaks');
}

/* ------------------------------------------------------- agreement on one clip */

function fullInterpolatedPos(clip, subject, t) {
  // independent linear interpolation of the raw recorded buffer
  const i0 = replayFrameAt(clip, t);
  const i1 = Math.min(clip.frames - 1, i0 + 1);
  const t0 = clip.times[i0];
  const t1 = clip.times[i1];
  const k = t1 > t0 + 1e-6 ? Math.max(0, Math.min(1, (t - t0) / (t1 - t0))) : 0;
  const o0 = i0 * 7;
  const o1 = i1 * 7;
  const d = subject.data;
  return {
    x: d[o0] + (d[o1] - d[o0]) * k,
    y: d[o0 + 1] + (d[o1 + 1] - d[o0 + 1]) * k,
    z: d[o0 + 2] + (d[o1 + 2] - d[o0 + 2]) * k,
  };
}

function verifyAgreement(clip, best, label) {
  ok(!!best, `${label}: a best moment exists`);
  if (!best) return;
  ok(best.start >= 0 && best.end <= clip.duration + 1e-6 && best.end > best.start, `${label}: window is inside the recording`);
  ok(best.start <= Math.max(0, best.anchorT - BEST_MOMENT.before) + 1e-3, `${label}: starts 1.2 s before the anchor`);
  ok(best.end >= Math.min(clip.duration, best.consequenceT + BEST_MOMENT.after) - 0.02, `${label}: ends 1.8 s after the consequence`);
  ok(best.anchorT >= best.start - 1e-6 && best.anchorT <= best.end + 1e-6, `${label}: anchor inside the short view`);
  ok(best.consequenceT >= best.anchorT - 1e-6 && best.consequenceT <= best.end + 1e-6, `${label}: consequence inside the short view`);
  // events: the short window is exactly the full clip's events in the same order
  const shortEvents = eventsInBestWindow(clip, best.start, best.end);
  const fullEvents = clip.events.filter((ev) => ev.t >= best.start - 1e-6 && ev.t <= best.end + 1e-6);
  ok(shortEvents.length === fullEvents.length && shortEvents.every((ev, i) => ev === fullEvents[i]), `${label}: short view events match the full replay`);
  ok(shortEvents.some((ev) => ev.type !== 'floater'), `${label}: the short view keeps real events`);
  // transforms: every sampled time in the short view and in the full clip agrees
  let maxDelta = 0;
  let samples = 0;
  for (let t = 0; t <= clip.duration + 1e-6; t += 1 / HZ) {
    const tt = Math.min(clip.duration, t);
    const pose = replayPoseAt(clip, clip.focus, tt);
    const raw = fullInterpolatedPos(clip, clip.focus, tt);
    maxDelta = Math.max(maxDelta, Math.abs(pose.px - raw.x), Math.abs(pose.py - raw.y), Math.abs(pose.pz - raw.z));
    samples += 1;
  }
  ok(samples > 4 && maxDelta < 1e-4, `${label}: short view and full replay read the same poses`, `max delta ${maxDelta}`);
  // the short view starts on a recorded sample of the same clip
  const f = replayFrameAt(clip, best.start);
  ok(f >= 0 && f < clip.frames, `${label}: the short view starts on a valid clip frame`);
  // the chosen view is a readable angle or null (blocked fallback)
  const view = bestMomentView(clip, best, 0, null);
  ok(view && Number.isFinite(view.yaw) && view.target && Number.isFinite(view.target.x), `${label}: three-quarter view available`);
  eq(bestMomentView(clip, best, 0, () => false), null, `${label}: blocked view falls back to the captured view`);
}

/* ------------------------------------------------------------- real sim helpers */

await RAPIER.init();
const G = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
G.free();

function fakeMesh() {
  return { visible: true };
}

/* --------------------------------------------------- cart chain (real Rapier) */

console.log('4. real recorded run: cart chain');
{
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 60;
  const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  world.createCollider(RAPIER.ColliderDesc.cuboid(40, 0.5, 40).setTranslation(0, -0.5, 0).setFriction(0.12), ground);
  const flyerBody = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic().setTranslation(-5.4, 0.34, 0).setLinvel(10.5, 0, 0)
      .setLinearDamping(0.01).setAngularDamping(0.2).setCcdEnabled(true)
  );
  world.createCollider(RAPIER.ColliderDesc.ball(0.3).setDensity(70).setFriction(0.05).setRestitution(0.05), flyerBody);
  const cartBody = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(-2.6, 0.55, 0).setLinearDamping(0.02));
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.45, 0.5, 0.34).setDensity(8).setFriction(0.12).setRestitution(0.05), cartBody);
  const boardBody = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(-0.55, 0.43, 0.02).setLinearDamping(0.02));
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.34, 0.42, 0.06).setDensity(0.8).setFriction(0.12).setRestitution(0.05), boardBody);
  const newsBody = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0.75, 0.46, -0.04).setLinearDamping(0.02));
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.3, 0.45, 0.3).setDensity(0.8).setFriction(0.12).setRestitution(0.05), newsBody);

  const rec = createReplayRecorder();
  rec.begin({ level: 'street', turn: 1 });
  rec.probe(() => {
    const v = flyerBody.linvel();
    return { score: 0, mult: 1, vx: v.x, vy: v.y, vz: v.z };
  });
  const flyerSubject = rec.watch('part', fakeMesh(), () => ({ t: flyerBody.translation(), r: flyerBody.rotation() }), { focus: true });
  ok(!!flyerSubject && rec.clip.focus === flyerSubject, 'cart chain: flyer is the recorded focus');
  rec.watch('prop', fakeMesh(), () => ({ t: cartBody.translation(), r: cartBody.rotation() }));
  rec.watch('prop', fakeMesh(), () => ({ t: boardBody.translation(), r: boardBody.rotation() }));
  rec.watch('prop', fakeMesh(), () => ({ t: newsBody.translation(), r: newsBody.rotation() }));

  let t = 0;
  let spent = false;
  let hitCart = false;
  let chain = false;
  let news = false;
  const startCart = cartBody.translation().x;
  const startBoard = boardBody.translation().x;
  const startNews = newsBody.translation().x;
  for (let i = 0; i < Math.round(5 / (1 / 60)); i += 1) {
    world.step();
    t += 1 / 60;
    if (!spent && t >= 0.2) {
      spent = true;
      rec.event('spend', { id: 'ouch-spend', use: 1, kind: 'lunge', x: 8.1, y: 0.4, z: 0 });
      rec.event('floater', { text: '-1 OUCH', x: 0.45, y: 0.6, kind: 'spend' });
    }
    const c = cartBody.translation();
    const cv = cartBody.linvel();
    if (!hitCart && cv.x > 1.0) {
      hitCart = true;
      rec.event('cart', { kind: 'prop', type: 'cart', speed: 6.2, dmg: 12, points: 180, x: +c.x.toFixed(2), y: +c.y.toFixed(2), z: +c.z.toFixed(2) });
      rec.event('floater', { text: '+180', x: 0.5, y: 0.5, kind: 'score' });
    }
    const b = boardBody.translation();
    if (hitCart && !chain && b.x - startBoard > 0.35) {
      chain = true;
      rec.event('chain', { x: +b.x.toFixed(2), y: +(b.y + 0.6).toFixed(2), z: +b.z.toFixed(2), points: 60 });
    }
    const n = newsBody.translation();
    const nv = newsBody.linvel();
    if (chain && !news && (n.x - startNews > 0.3 || Math.hypot(nv.x, nv.z) > 0.6)) {
      news = true;
      rec.event('bin', { kind: 'prop', type: 'bin', speed: 4.6, dmg: 8, points: 120, x: +n.x.toFixed(2), y: +n.y.toFixed(2), z: +n.z.toFixed(2) });
    }
    rec.sample(1 / 60, t);
  }
  const clip = rec.finish();
  ok(clip && clip.frames >= 40 && clip.live >= 2, 'cart chain: clip recorded real moving bodies', clip ? `${clip.frames} frames, ${clip.live} live` : 'none');
  ok(spent && hitCart && chain, 'cart chain: the cart hit and chain actually happened', `${spent} ${hitCart} ${chain}`);
  ok(cartBody.translation().x > startCart + 0.8, 'cart chain: the cart really moved');
  const best = findBestMoment(clip);
  ok(best && best.id === 'spend-impact', 'cart chain: best moment is the spend and the fresh cart impact', JSON.stringify(best));
  const winEvents = best ? eventsInBestWindow(clip, best.start, best.end) : [];
  ok(winEvents.some((ev) => ev.type === 'chain'), 'cart chain: the chain reaction is inside the short window');
  ok(best && best.consequence && best.consequence.type === 'cart', 'cart chain: the consequence names the hit cart');
  const poseBefore = { ...flyerBody.translation() };
  verifyAgreement(clip, best, 'cart chain');
  const poseAfter = flyerBody.translation();
  ok(Math.abs(poseAfter.x - poseBefore.x) < 1e-9 && Math.abs(poseAfter.y - poseBefore.y) < 1e-9, 'cart chain: reading the replay never steps the live world');
  world.free();
}

/* ---------------------------------------------------- water landing (real Rapier) */

console.log('5. real recorded run: water landing');
{
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 60;
  const waterY = 1.5;
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 5.2, 0).setLinvel(1.5, 0, 0).setLinearDamping(0.02)
  );
  world.createCollider(RAPIER.ColliderDesc.ball(0.32).setDensity(45).setFriction(0.4), body);
  const rec = createReplayRecorder();
  rec.begin({ level: 'park', turn: 1 });
  rec.probe(() => {
    const v = body.linvel();
    return { score: 0, mult: 1, vx: v.x, vy: v.y, vz: v.z };
  });
  rec.watch('part', fakeMesh(), () => ({ t: body.translation(), r: body.rotation() }), { focus: true });
  let t = 0;
  let spent = false;
  let splashed = false;
  let prevY = body.translation().y;
  for (let i = 0; i < Math.round(4.2 / (1 / 60)); i += 1) {
    world.step();
    t += 1 / 60;
    if (!spent && t >= 0.25) {
      spent = true;
      rec.event('spend', { id: 'ouch-spend', use: 1, kind: 'lunge', x: 0.2, y: 4.3, z: 0 });
    }
    const p = body.translation();
    const v = body.linvel();
    if (!splashed && prevY > waterY && p.y <= waterY && v.y < 0) {
      splashed = true;
      const speed = Math.abs(v.y);
      rec.event('water', {
        kind: 'landing', type: 'water', surface: 'water', name: 'WATER', part: 'pelvis',
        speed: +speed.toFixed(2), dmg: 12, points: 60, x: +p.x.toFixed(2), y: waterY, z: +p.z.toFixed(2),
      });
      rec.event('splash', { x: +p.x.toFixed(2), y: waterY, z: +p.z.toFixed(2), label: 'SPLASH!', size: 1.3 });
      rec.event('floater', { text: 'SPLASH!', x: 0.5, y: 0.45, kind: 'combo' });
    }
    prevY = p.y;
    rec.sample(1 / 60, t);
  }
  const clip = rec.finish();
  ok(clip && clip.frames >= 40, 'water landing: clip recorded a real fall', clip ? `${clip.frames} frames` : 'none');
  ok(splashed, 'water landing: the body crossed the water line');
  const best = findBestMoment(clip);
  ok(best && best.id === 'spend-impact', 'water landing: spend plus the fresh water landing is chosen', JSON.stringify(best));
  ok(best && best.consequence && (best.consequence.type === 'water' || best.consequence.type === 'splash'), 'water landing: the consequence is the recorded splash');
  const winEvents = best ? eventsInBestWindow(clip, best.start, best.end) : [];
  ok(winEvents.some((ev) => ev.type === 'splash'), 'water landing: the splash event is inside the short window');
  verifyAgreement(clip, best, 'water landing');
  world.free();
}

/* ------------------------------------------------ coaster exit (real Theme Park run) */

console.log('6. real recorded run: coaster exit');
{
  // deterministic launch jitter, the same generator the Phase 11 runs use
  let rng = 0x5eed1234;
  Math.random = () => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return rng / 4294967296;
  };
  const DT = CONFIG.physics.timestep;
  CONFIG.launch.origin.x = -26;
  CONFIG.launch.origin.y = 14;
  CONFIG.launch.origin.z = 0;
  const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
  world.timestep = DT;
  world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
  world.integrationParameters.contactNaturalFrequency = CONFIG.physics.contactNaturalFrequency;
  world.integrationParameters.normalizedMaxCorrectiveVelocity = CONFIG.physics.maxCorrectiveVelocity;
  const level = createThemeParkLevel(RAPIER, world, { phase11: true });
  const ragdoll = createRagdoll(RAPIER, world, CONFIG);
  const rides = level.rides;
  const ride = rides.coasters[0];
  for (const part of ragdoll.parts) {
    part.body.setLinearDamping(launchDrag('themepark'));
    part.body.setAngularDamping(CONFIG.ragdoll.angularDamping);
  }
  const power = 0.310;
  const yaw = 1.131;
  const pitch = 0.390;
  const o = pouchOrigin(power, yaw, pitch);
  ragdoll.place({ x: o.x, y: o.y, z: o.z }, 0, yaw);
  const dir = aimDirection(yaw, pitch);
  ragdoll.launch(dir, aimSpeed(power, launchScale('themepark')), 1.1 + power * 0.9);

  const rec = createReplayRecorder();
  rec.begin({ level: 'themepark', turn: 1 });
  rec.probe(() => {
    const v = ragdoll.pelvisLinvel();
    return { score: 0, mult: 1, vx: v.x, vy: v.y, vz: v.z };
  });
  for (const part of ragdoll.parts) {
    const s = rec.watch('part', fakeMesh(), () => ({ t: part.body.translation(), r: part.body.rotation() }));
    if (part.name === 'pelvis') rec.setFocus(s);
  }
  let t = 0;
  rec.sample(1 / 20, 0);
  rec.event('launch', { power, speed: aimSpeed(power, launchScale('themepark')), spin: 1.1 + power * 0.9 });
  let riding = null;
  let boarded = null;
  let exited = null;
  let landed = null;
  let steps = 0;
  for (let i = 0; i < Math.round(18 / DT); i += 1) {
    rides.update(DT, ragdoll);
    world.step();
    t += DT;
    steps += 1;
    rec.sample(DT, t);
    const p = ragdoll.pelvisPos();
    let now = null;
    for (const c of rides.coasters) {
      const occ = c.occupant ? c.occupant('player') : null;
      if (occ) {
        now = { ride: occ.ride || c.name || 'COASTER', car: occ.car, seat: occ.seat };
        break;
      }
    }
    if (riding && !now) {
      exited = { t, x: p.x, y: p.y, z: p.z };
      rec.event('seat', {
        id: 'ride-exit', ride: riding.ride, kind: 'coaster', car: riding.car, seat: riding.seat,
        x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2),
      });
      riding = null;
    } else if (now && (!riding || riding.ride !== now.ride || riding.car !== now.car)) {
      riding = now;
      if (!boarded) boarded = { t, ...now };
      rec.event('seat', {
        id: 'ride-board', ride: now.ride, kind: 'coaster', car: now.car, seat: now.seat,
        x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2),
      });
    }
    rides.takeSeat(p, 'player');
    if (exited && !landed) {
      const v = ragdoll.pelvisLinvel();
      if (p.y < 0.55 && Math.abs(v.y) < 1.2) {
        landed = { t, x: p.x, y: p.y, z: p.z };
        rec.event('ground', {
          kind: 'landing', type: 'ground', surface: 'ground', name: 'GROUND', part: 'pelvis',
          speed: 8.4, dmg: 11, points: 60, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2),
        });
      }
    }
    if (landed && t - landed.t > 0.8) break;
    if (!exited && t > 16) break;
  }
  const clip = rec.finish();
  ok(boarded && /BIG/.test(boarded.ride), 'coaster exit: the flyer really boarded the Big Coaster', JSON.stringify(boarded));
  ok(!!exited, 'coaster exit: the ride let the flyer go');
  ok(!!landed, 'coaster exit: the flyer landed after the exit');
  ok(clip && clip.frames >= 50 && clip.live >= 3, 'coaster exit: clip recorded the flyer and the ride', clip ? `${clip.frames} frames, ${clip.live} live` : 'none');
  const exitEv = clip ? clip.events.find((ev) => ev.type === 'seat' && ev.id === 'ride-exit') : null;
  const boardEv = clip ? clip.events.find((ev) => ev.type === 'seat' && ev.id === 'ride-board') : null;
  ok(exitEv && boardEv && exitEv.t > boardEv.t, 'coaster exit: stable ride-board then ride-exit markers with timestamps');
  const best = findBestMoment(clip);
  ok(best && best.id === 'ride-exit', 'coaster exit: the short best moment is the ride exit', JSON.stringify(best));
  if (best && exitEv) {
    near(best.anchorT, exitEv.t, 0.02, 'coaster exit: the exit marker is the anchor');
    ok(best.consequence && best.consequence.type === 'ground', 'coaster exit: the landing is the consequence');
  }
  verifyAgreement(clip, best, 'coaster exit');
  world.free();
}

/* --------------------------------------------- very short uneventful run */

console.log('7. real recorded run: very short uneventful');
{
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 60;
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 1, 0).setLinvel(2, 1, 0));
  world.createCollider(RAPIER.ColliderDesc.ball(0.2).setDensity(20), body);
  const rec = createReplayRecorder();
  rec.begin({ level: 'park', turn: 1 });
  rec.watch('part', fakeMesh(), () => ({ t: body.translation(), r: body.rotation() }), { focus: true });
  let t = 0;
  for (let i = 0; i < Math.round(1.1 / (1 / 60)); i += 1) {
    world.step();
    t += 1 / 60;
    rec.sample(1 / 60, t);
  }
  const clip = rec.finish();
  ok(clip && clip.duration < BEST_MOMENT.minClip, 'very short run: clip is shorter than the minimum', clip ? clip.duration.toFixed(2) : 'none');
  eq(findBestMoment(clip), null, 'very short uneventful run: no best moment, control hidden');
  world.free();
}

/* --------------------------------------------------------- wiring and source */

console.log('8. wiring: button, short view, camera hand-over, hit words, voice');
{
  ok(/data-rp="best"[^>]*hidden[^>]*>BEST MOMENT</.test(replaySrc), 'studio has one hidden BEST MOMENT control');
  ok(/state\.best = findBestMoment\(clip\)/.test(replaySrc) && /el\.best\.hidden = !state\.best/.test(replaySrc), 'the control is shown only when a moment exists');
  ok(/function playBestMoment\(\)/.test(replaySrc) && /state\.speed = 1/.test(replaySrc), 'best moment plays at normal speed');
  ok(/state\.bestPlay = \{ start: best\.start, end: best\.end \}/.test(replaySrc), 'the short view is the clip window, not a new recording');
  ok(/state\.bestPlay && state\.playing && state\.t >= state\.bestPlay\.end/.test(replaySrc), 'the short view stops at the end of its window');
  ok(/bestMomentView\(clip, best, state\.yaw, state\.viewClear\)/.test(replaySrc), 'the studio asks for a readable three-quarter view with the clear-view probe');
  ok(/if \(act === 'best'\) return playBestMoment\(\);/.test(replaySrc), 'the button starts the short view');
  ok(/function releaseBestCam\(\)/.test(replaySrc), 'the player can take the camera');
  ok(/any touch on the picture takes the camera at once/.test(replaySrc)
    && (replaySrc.match(/releaseBestCam\(\);/g) || []).length >= 6, 'camera gestures, modes and the wheel all hand the camera back');
  ok(/onSeek/.test(replaySrc) && /onEvent\(ev, \{ speed: state\.speed, best: !!state\.bestPlay, scrubbing: false \}\)/.test(replaySrc), 'events carry the playback speed to the voice gate');

  const applySection = section(main, 'function applyReplayEvent(ev, info = {}) {', 'function fire() {');
  ok(/ev\.type === 'crashReaction'/.test(applySection) && /replayVoice\(ev, info\)/.test(applySection), 'replay voices the recorded gag line');
  ok(!/hud\.floater\(ev\.label \|\| 'SPLASH!'/.test(applySection), 'replay does not add a second splash word over the recorded one');
  ok(/replayVoiceAllowed\(\{ speed:/.test(main) && /cancelSpeech/.test(main) && /stopPerformanceCue/.test(main), 'voice gate, speech cancel and cue stop are wired');
  ok(/clearFloaters/.test(main) && /clearFloaters: floaters\.clear/.test(hudSrc) && /clear\(\) \{/.test(hudSrc), 'replay seeks and closes clear hit words');
  ok(/recordEvent\('spend', \{/.test(main) && /id: 'ouch-spend'/.test(main), 'every deliberate OUCH spend records a stable marker');
  ok(/recordEvent\('rebound', \{/.test(main) && /id: 'miss-rebound'/.test(main), 'a missed ride rebound records a stable marker');
  ok(/id: 'ride-board'/.test(main) && /id: 'ride-exit'/.test(main), 'coaster board and exit record stable markers');
  ok(/viewClear: \(from, to\) => replayViewClear\(from, to\)/.test(main) && /onSeek: \(\) => applyReplaySeek\(\)/.test(main), 'main supplies the clear-view probe and seek hook');
  ok(/\.replay-open #floaters \{\s*opacity: 1;/.test(cssSrc), 'recorded hit words are visible over replay');
  const floaterBlock = section(cssSrc, '.floater {', '}');
  ok(/background: none;/.test(floaterBlock) && /border: 0;/.test(floaterBlock) && /box-shadow: none;/.test(floaterBlock), 'hit words stay plain coloured text with no box');
  ok(/\.rp-tool\[hidden\] \{ display: none; \}/.test(cssSrc), 'the hidden best button really leaves the bar');
}

console.log(`\nphase12-best-moment: ${checks - failures}/${checks} checks passed`);
if (failures > 0) {
  console.log('FAILURES:');
  process.exit(1);
}
console.log('OK: the best moment is one short window of the same recorded clip, with a readable view, plain hit words and a gated gag voice.');
