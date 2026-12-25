// Phase 07 — shared crash presentation for the seven women (plain node).
//
// Checks:
//   1. cast table: exactly the seven women, male cast absent, every woman has
//      an anticipation, a delayed reaction, a face state, comeback variants and
//      gaps inside 0.30-0.70 s;
//   2. quiet-gap state machine: hard non-water hit schedules one comeback in a
//      quiet gap; slow contact only flinches; water, another major hit, a
//      transition and a new launch cancel or reset it; one voiced gag per run;
//      mute keeps the visual reaction; variants vary across rolls;
//   3. replay reconstruction from recorded events only: gesture, face and
//      accessory pose at any time t, with no audio, score or currency fields;
//   4. source wiring: audio lines exist for every variant key, every gesture is
//      implemented in skinnedHero.js, main.js has no old LANDING_CUE shortcut,
//      replay calls the overlay hook and the replay paths never play voice.
import { readFileSync } from 'node:fs';
import {
  CRASH_WOMEN, CRASH_PRESENTATION, CRASH_GESTURES, GESTURE_DURATION,
  isCrashWoman, crashFor, gestureDuration, ramp, blinkAmount, browAmount,
  pickComeback, createCrashState, endCrashAntic, cancelComeback, noteCrashHit,
  comebackDue, fireComeback, fireRestComeback, replayCrashOverlay, replayCrashVariant,
} from '../src/crashPresentation.js';

let failed = 0;
let total = 0;
function ok(cond, name, detail = '') {
  total += 1;
  if (!cond) failed += 1;
  if (!cond || process.env.VERBOSE) console.log(`${cond ? '  ok' : 'FAIL'}: ${name}${detail ? ` (${detail})` : ''}`);
}

const src = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
const mainSrc = src('main.js');
const heroSrc = src('skinnedHero.js');
const audioSrc = src('audio.js');
const replaySrc = src('replay.js');

// ---- 1. cast table -------------------------------------------------------
ok(CRASH_WOMEN.length === 7, 'cast: seven women');
ok(JSON.stringify(Object.keys(CRASH_PRESENTATION)) === JSON.stringify(CRASH_WOMEN), 'cast: table keys are exactly the seven women in order');
const MALE_CAST = ['noah', 'riot-rex', 'dusty-drifter', 'jack-crash', 'emerald-ace', 'throttle', 'chrome-reaper',
  'bonehead', 'captain-catastrophe', 'nine-to-five', 'castaway', 'vacation-disaster'];
ok(MALE_CAST.every((id) => !isCrashWoman(id) && crashFor(id) === null), 'cast: male cast has no crash-presentation entry');
for (const id of CRASH_WOMEN) {
  const c = CRASH_PRESENTATION[id];
  ok(c.antic && c.reaction && c.face && Array.isArray(c.voice) && c.voice.length > 0, `${id}: has antic, reaction, face and voice list`);
  ok(c.antic.gesture !== c.reaction.gesture, `${id}: anticipation and reaction are different gestures`, `${c.antic.gesture}/${c.reaction.gesture}`);
  const anticOk = c.antic.gesture === 'wave' || CRASH_GESTURES.includes(c.antic.gesture);
  const reactOk = ['card-drop', 'poms'].includes(c.reaction.gesture) || CRASH_GESTURES.includes(c.reaction.gesture);
  ok(anticOk && reactOk, `${id}: gestures are implemented`, `${c.antic.gesture}/${c.reaction.gesture}`);
  ok(gestureDuration(c.antic.gesture) >= 0.8 && gestureDuration(c.reaction.gesture) >= 0.8, `${id}: gesture durations are >= 0.8 s`);
  ok(c.face === 'blink' || c.face === 'brow', `${id}: face state is blink or brow`, c.face);
  ok(c.gaps.length > 0 && c.gaps.every((g) => g >= 0.30 && g <= 0.70), `${id}: gaps inside 0.30-0.70 s`, c.gaps.join(','));
  ok(c.gaps.every((g, i) => i === 0 || g > c.gaps[i - 1]), `${id}: gaps increase`);
  if (id === 'simone-sparks') {
    ok(c.restDriven === true && c.voice.length === 1 && c.voice[0] === 'quiet-eight', 'simone: rest-driven quiet-eight finish kept');
  } else {
    ok(c.voice.length >= 3 && new Set(c.voice).size === c.voice.length, `${id}: at least three distinct comeback variants`);
  }
}
ok(new Set(CRASH_WOMEN.flatMap((id) => CRASH_PRESENTATION[id].voice)).size === CRASH_WOMEN.flatMap((id) => CRASH_PRESENTATION[id].voice).length, 'cast: every voice key belongs to exactly one woman');
ok(new Set(CRASH_WOMEN.map((id) => CRASH_PRESENTATION[id].antic.gesture)).size === 7, 'cast: every woman has her own anticipation gesture');
ok(new Set(CRASH_WOMEN.map((id) => CRASH_PRESENTATION[id].reaction.gesture)).size === 7, 'cast: every woman has her own delayed reaction gesture');

// ---- 2. envelopes and face curves ---------------------------------------
ok(ramp(0, 1) === 0 && ramp(1, 1) === 0 && ramp(-1, 1) === 0, 'ramp: zero outside the gesture window');
let peak = 0;
for (let a = 0; a <= 1; a += 0.01) peak = Math.max(peak, ramp(a, 1));
ok(peak === 1, 'ramp: reaches full strength mid gesture');
ok(ramp(0.5, 0.95) > 0.99, 'ramp: holds the pose in the middle');
ok(ramp(0.9, 0.95) < 0.5, 'ramp: fades out before the end');
ok(blinkAmount(0) === 0 && blinkAmount(0.07) === 1 && blinkAmount(0.22) === 0 && blinkAmount(0.3) === 0, 'blink: opens, closes fully, reopens, then stays off');
ok(browAmount(0) === 0 && browAmount(0.15) === 1 && browAmount(0.42) === 0, 'brow: raises, holds, settles, then stays off');
ok(blinkAmount(0.06) > 0 && blinkAmount(0.19) > 0 && blinkAmount(0.19) < 1, 'blink: transition frames are partial, not a hard pop');

// ---- 3. variant and gap selection ---------------------------------------
for (const id of CRASH_WOMEN) {
  const c = CRASH_PRESENTATION[id];
  const keys = new Set();
  const gaps = new Set();
  for (let i = 0; i < 24; i += 1) {
    const p = pickComeback(id, () => i / 24);
    keys.add(p.key);
    gaps.add(p.gap);
    ok(c.voice[p.variant] === p.key && p.gap >= 0.30 && p.gap <= 0.70, `${id}: pick ${i} maps to a valid key and gap`);
  }
  ok(keys.size === c.voice.length, `${id}: rolls reach every variant`, `${keys.size}/${c.voice.length}`);
  ok(gaps.size === c.gaps.length, `${id}: rolls reach every gap`, `${gaps.size}/${c.gaps.length}`);
}
ok(pickComeback('noah', () => 0.5) === null, 'pick: returns null for the male cast');

// ---- 4. quiet-gap state machine -----------------------------------------
ok(createCrashState('noah', 5) === null, 'state: null for the male cast');
{
  const s = createCrashState('viper-vale', 0);
  ok(s.anticAt === 0 && s.anticGesture === 'strap' && s.pending === null && s.spoken === false, 'state: launch starts the anticipation with no pending voice');
  // slow contact at 0.4 s: flinch only, anticipation ends
  const slow = noteCrashHit(s, { at: 0.4, rank: 1, surface: 'ground', roll: () => 0.1 });
  ok(slow.flinch === true && slow.scheduled === false && s.pending === null, 'slow contact: small flinch, no voice scheduled');
  ok(s.anticAt === null && s.anticDone === true, 'slow contact: launch anticipation released at the first real hit');
  ok(s.flinchAt === 0.4, 'slow contact: flinch time recorded');
  noteCrashHit(s, { at: 0.5, rank: 1, surface: 'ground', roll: () => 0.1 });
  ok(s.flinchAt === 0.4, 'slow contact: second bump inside the flinch window does not restart it');
  // hard ground hit at 1.0 s with a gap of 0.5 s
  const hard = noteCrashHit(s, { at: 1.0, rank: 2, surface: 'ground', roll: () => 0.4 });
  ok(hard.scheduled === true && s.pending && s.pending.hitAt === 1.0, 'hard hit: one comeback scheduled');
  ok(s.pending.gap >= 0.30 && s.pending.gap <= 0.70 && s.pending.gap === s.pending.at - 1.0, 'hard hit: scheduled 0.30-0.70 s after the hit');
  ok(comebackDue(s, 1.0 + s.pending.gap - 0.01, { live: true, water: false, quiet: true }) === null, 'quiet gap: not due before the gap ends');
  ok(comebackDue(s, 1.0 + s.pending.gap, { live: true, water: false, quiet: false }) === null, 'quiet gap: waits while another hit is still landing');
  ok(comebackDue(s, 1.0 + s.pending.gap, { live: true, water: false, quiet: true, hitStop: true }) === null, 'quiet gap: waits out hit stop');
  ok(comebackDue(s, 1.0 + s.pending.gap, { live: false, water: false, quiet: true }) === null, 'quiet gap: not due when the run is not live');
  const due = comebackDue(s, 1.0 + s.pending.gap, { live: true, water: false, quiet: true });
  ok(due && due.key === s.pending.key, 'quiet gap: due once quiet and past the gap');
  const fireAt = 1.0 + s.pending.gap;
  const fired = fireComeback(s, fireAt, { muted: false });
  ok(fired && fired.key && fired.voice === fired.key && fired.gap === due.gap, 'fire: speaks the selected variant');
  ok(fired.at === fireAt && s.spoken === true && s.pending === null, 'fire: spoken flag set, nothing pending');
  ok(s.reactionAt === fired.at && s.reactionGesture === 'glance' && s.reactionDuration === 1.0, 'fire: delayed reaction starts with the line');
  ok(fired.face === 'brow' && fired.gesture === 'glance', 'fire: reaction carries the face state and gesture');
  ok(fireComeback(s, 9, {}) === null, 'once per run: nothing left to fire');
  const later = noteCrashHit(s, { at: 5, rank: 3, surface: 'ground', roll: () => 0.2 });
  ok(later.scheduled === false && later.reason === 'spent' && s.pending === null, 'once per run: a later hard hit does not schedule another gag');
}
{
  // another major hit before the pending one speaks replaces it
  const s = createCrashState('marisol-vega', 0);
  noteCrashHit(s, { at: 1.0, rank: 2, surface: 'ground', roll: () => 0.9 });
  const first = { ...s.pending };
  noteCrashHit(s, { at: 1.2, rank: 3, surface: 'roof', roll: () => 0.0 });
  ok(s.pending && s.pending.at !== first.at && s.pending.hitAt === 1.2, 'another major hit: old pending is replaced from the new hit');
  ok(s.cancels.some((c) => c.reason === 'major-hit' && c.at === 1.2), 'another major hit: cancel reason recorded');
  ok(comebackDue(s, 1.2 + s.pending.gap - 0.01, { live: true, water: false, quiet: true }) === null && s.pending && s.pending.hitAt === 1.2, 'another major hit: the new comeback waits its own gap');
  const fired = fireComeback(s, s.pending.at, { muted: true });
  ok(fired && fired.voice === null && fired.gesture === 'second-take' && fired.duration === 1.05, 'mute: voice skipped, reaction and face still play');
  ok(s.spoken === true && s.variant === 0, 'mute: run counts as spent and records the chosen variant');
}
{
  // water cancels a pending comeback and never schedules one itself
  const s = createCrashState('jungle-jinx', 0);
  const wet = noteCrashHit(s, { at: 1.0, rank: 3, surface: 'water', roll: () => 0.5 });
  ok(wet.scheduled === false && wet.reason === 'water' && s.pending === null, 'water: hard splash never schedules a voice');
  ok(s.spoken === false, 'water: a splash does not spend the run');
  noteCrashHit(s, { at: 2.0, rank: 2, surface: 'ground', roll: () => 0.5 });
  ok(s.pending && s.pending.hitAt === 2.0, 'water: a later dry hit can still schedule the gag');
  const due = comebackDue(s, s.pending.at, { live: true, water: true, quiet: true });
  ok(due === null && s.pending === null && s.cancels.some((c) => c.reason === 'water'), 'water during the wait: pending comeback cancelled');
  ok(comebackDue(s, s.pending ? s.pending.at : 99, { live: true, water: false, quiet: true }) === null, 'water during the wait: nothing fires later');
}
{
  // slow contact during the wait does not stale a pending comeback
  const s = createCrashState('crash-nurse', 0);
  noteCrashHit(s, { at: 1.0, rank: 2, surface: 'ground', roll: () => 0.5 });
  const at = s.pending.at;
  noteCrashHit(s, { at: 1.1, rank: 1, surface: 'ground', roll: () => 0.5 });
  ok(s.pending && s.pending.at === at, 'slow contact during the wait: pending comeback is kept');
  ok(s.flinchAt === 1.1, 'slow contact during the wait: flinch still plays');
}
{
  // transition cancels; new launch resets everything
  const s = createCrashState('midnight-mercy', 0);
  noteCrashHit(s, { at: 1.0, rank: 2, surface: 'ground', roll: () => 0.5 });
  ok(cancelComeback(s, 'transition', 1.1) === true && s.pending === null, 'transition: pending comeback cancelled');
  ok(s.cancels.some((c) => c.reason === 'transition'), 'transition: cancel reason recorded');
  ok(s.spoken === false, 'transition: cancelled comeback does not spend the run');
  const fresh = createCrashState('midnight-mercy', 7);
  ok(fresh.anticAt === 7 && fresh.pending === null && fresh.spoken === false && fresh.cancels.length === 0, 'new launch: fresh track with its own anticipation');
  ok(endCrashAntic(s) === false, 'antic end: already-ended anticipation reports false');
}
{
  // Simone's rest-driven finish stays on the existing Phase 06 rules
  const s = createCrashState('simone-sparks', 0);
  const r = noteCrashHit(s, { at: 1.0, rank: 2, surface: 'ground', roll: () => 0.5 });
  ok(r.scheduled === false && r.reason === 'rest-driven' && s.pending === null, 'simone: no gap-scheduled voice; her finish waits for rest');
  ok(s.anticAt === null, 'simone: interrupted cheer ends at the hit');
  const fired = fireRestComeback(s, 2.4, { muted: false, port: 'R' });
  ok(fired && fired.key === 'quiet-eight' && fired.gesture === 'poms' && fired.port === 'R' && fired.face === 'blink', 'simone: quiet-eight recorded as her crash reaction');
  ok(fireRestComeback(s, 3.0, {}) === null, 'simone: quiet-eight fires once');
  const m = createCrashState('simone-sparks', 0);
  const muted = fireRestComeback(m, 2.0, { muted: true, port: 'L' });
  ok(muted && muted.voice === null && muted.gesture === 'poms', 'simone: mute skips the voice, keeps the lift');
}

// ---- 5. replay reconstruction (visual only) ------------------------------
{
  const events = [
    { f: 0, t: 0.0, type: 'launch' },
    { f: 1, t: 0.0, type: 'crashAntic', gesture: 'strap', at: 4.48, duration: 0.95 },
    { f: 70, t: 1.2, type: 'hit', part: 'torso' },
    { f: 100, t: 1.7, type: 'crashReaction', gesture: 'glance', variant: 2, key: 'still-got-it', gap: 0.5, at: 9.92, duration: 1.0, face: 'brow' },
  ];
  const frozen = JSON.stringify(events);
  const a = replayCrashOverlay(events, 0.2, 'viper-vale');
  ok(a && a.gesture === 'strap' && Math.abs(a.age - 0.2) < 1e-6 && a.face === null, 'replay: launch anticipation rebuilt before the first hit');
  ok(replayCrashOverlay(events, 0.0, 'viper-vale').gesture === 'strap', 'replay: launch frame at t=0 shows the anticipation');
  ok(replayCrashOverlay(events, 1.2, 'viper-vale') === null, 'replay: first real hit removes the anticipation at once');
  ok(replayCrashOverlay(events, 1.6, 'viper-vale') === null, 'replay: quiet gap between hit and comeback shows no gesture');
  const r = replayCrashOverlay(events, 1.9, 'viper-vale');
  ok(r && r.gesture === 'glance' && Math.abs(r.age - 0.2) < 1e-6 && r.face === 'brow' && Math.abs(r.faceAge - 0.2) < 1e-6, 'replay: delayed reaction and face rebuilt at its own time');
  ok(r.variant === 2, 'replay: records the selected variant');
  ok(replayCrashOverlay(events, 2.8, 'viper-vale') === null, 'replay: reaction clears after its duration');
  ok(replayCrashOverlay(events, 1.9, 'noah') === null, 'replay: no overlay for the male cast');
  ok(JSON.stringify(events) === frozen, 'replay: reconstruction never mutates the recorded events');
  const keys = Object.keys(r).sort();
  ok(keys.every((k) => ['age', 'cardAge', 'duration', 'face', 'faceAge', 'gesture', 'port', 'variant'].includes(k)), 'replay: overlay result is visual fields only', keys.join(','));
  const v = replayCrashVariant(events);
  ok(v && v.variant === 2 && v.key === 'still-got-it' && v.gesture === 'glance' && v.at === 9.92, 'replay: recorded variant and sim time can be read back');
}
{
  // wave anticipation, card drop, flinch and poms replay
  const wave = [{ t: 0, type: 'crashAntic', gesture: 'wave', at: 2.14, duration: 1.7 }, { t: 1.0, type: 'hit' }];
  ok(replayCrashOverlay(wave, 0.3, 'marisol-vega').gesture === 'wave', 'replay: marisol wave anticipation');
  ok(replayCrashOverlay(wave, 1.05, 'marisol-vega') === null, 'replay: marisol wave cut by the first hit');
  const card = [
    { t: 0.2, type: 'crashAntic', gesture: 'flick', at: 2.0, duration: 0.95 },
    { t: 1.0, type: 'crashReaction', gesture: 'card-drop', variant: null, gap: 0, at: 6.2, duration: 0.95, face: 'blink' },
    { t: 1.6, type: 'crashReaction', gesture: 'card-drop', variant: 0, key: 'exactly-as-rehearsed', gap: 0.6, at: 6.8, duration: 0.95, face: 'blink' },
  ];
  const c = replayCrashOverlay(card, 1.5, 'vesper-hex');
  ok(c && c.gesture === 'card-drop' && Math.abs(c.age - 0.5) < 1e-6 && c.cardAge === 0.5 && c.face === 'blink', 'replay: vesper card drop with blink at its recorded start');
  const c2 = replayCrashOverlay(card, 2.3, 'vesper-hex');
  ok(c2 && c2.gesture === null && Math.abs(c2.cardAge - 1.3) < 1e-6, 'replay: dropped card stays at her boot after the drop animation, not restarted by the later line');
  ok(replayCrashOverlay([{ t: 0.5, type: 'crashAntic', gesture: 'flick', at: 2.0, duration: 0.95 }], 0.7, 'vesper-hex').cardAge === undefined, 'replay: no card state before the recorded drop');
  ok(replayCrashVariant(card).key === 'exactly-as-rehearsed' && replayCrashVariant(card).variant === 0, 'replay: vesper variant read from the voiced event');
  const flinch = [{ t: 0.8, type: 'crashFlinch', at: 5.8 }];
  const f = replayCrashOverlay(flinch, 1.0, 'crash-nurse');
  ok(f && f.gesture === 'flinch' && f.face === 'blink' && Math.abs(f.age - 0.2) < 1e-6, 'replay: slow-contact flinch with blink');
  ok(replayCrashOverlay(flinch, 1.3, 'crash-nurse') === null, 'replay: flinch clears after its duration');
  const poms = [{ t: 2.0, type: 'crashReaction', gesture: 'poms', variant: 0, key: 'quiet-eight', at: 8.6, duration: 1.05, face: 'blink', port: 'R' }];
  const p = replayCrashOverlay(poms, 2.4, 'simone-sparks');
  ok(p && p.gesture === 'poms' && p.port === 'R' && p.face === 'blink', 'replay: simone quiet-eight lift reconstructed with its port');
  const laterHit = [{ t: 0, type: 'crashAntic', gesture: 'board', at: 3.1, duration: 0.95 }, { t: 0.6, type: 'hit' }];
  ok(replayCrashOverlay(laterHit, 0.59, 'crash-nurse') !== null && replayCrashOverlay(laterHit, 0.6, 'crash-nurse') === null, 'replay: anticipation visible until the first hit frame, hidden from it onward');
  // real clips store the surface as `type` (ground/prop/...) with kind + speed,
  // and record sim time in `at` while the replay clock is `t`: the overlay must
  // follow the clip clock, not the sim time.
  const groundClip = [
    { t: 0.0, type: 'crashAntic', gesture: 'strap', at: 4.48, duration: 0.95 },
    { t: 4.8666, type: 'ground', kind: 'landing', speed: 24.22, dmg: 72, points: 312 },
    { t: 5.4, type: 'crashReaction', gesture: 'glance', variant: 1, key: 'call-it-a-detour', gap: 0.5, at: 9.92, duration: 1, face: 'brow' },
  ];
  const clip = (t) => replayCrashOverlay(groundClip, t, 'viper-vale');
  ok(clip(0.2) && Math.abs(clip(0.2).age - 0.2) < 1e-6 && clip(0.2).gesture === 'strap', 'replay: recorded launch gesture rebuilt on the clip clock, not sim time');
  ok(clip(4.86) === null && clip(4.8666) === null, 'replay: recorded ground landing leaves no launch gesture at the hit');
  const longAntic = [{ t: 0, type: 'crashAntic', gesture: 'cheer', at: 2, duration: 6 }, { t: 4.8666, type: 'ground', kind: 'landing', speed: 24.22 }];
  ok(replayCrashOverlay(longAntic, 4.8, 'simone-sparks') !== null && replayCrashOverlay(longAntic, 4.8666, 'simone-sparks') === null, 'replay: first recorded landing cuts even a long anticipation');
  ok(clip(3.0) === null, 'replay: mid-flight after the gesture window shows no overlay');
  ok(clip(5.39) === null, 'replay: quiet gap before the recorded reaction shows no overlay');
  ok(clip(5.5) && clip(5.5).gesture === 'glance' && clip(5.5).face === 'brow', 'replay: recorded reaction rebuilt after the hit');
}

// ---- 6. source wiring ----------------------------------------------------
const linesBlock = audioSrc.slice(audioSrc.indexOf('RECOVERY_LINES = {'), audioSrc.indexOf('function performanceCue'));
const cueStart = audioSrc.indexOf('function performanceCue');
const cueBlock = audioSrc.slice(cueStart, audioSrc.indexOf('function cancelSpeech', cueStart) > 0 ? audioSrc.indexOf('function cancelSpeech', cueStart) : cueStart + 16000);
for (const key of new Set(CRASH_WOMEN.flatMap((id) => CRASH_PRESENTATION[id].voice))) {
  if (key === 'found-the-exit') continue; // existing separate branch
  ok(linesBlock.includes(`'${key}': { text:`) && cueBlock.includes(`case '${key}':`), `audio: line and performanceCue case exist for "${key}"`);
}
for (const g of CRASH_GESTURES) {
  if (g === 'wave' || g === 'flinch') continue;
  ok(heroSrc.includes(`case '${g}':`), `skinnedHero: gesture "${g}" implemented`);
}
ok(heroSrc.includes("case 'flinch':") && heroSrc.includes('export function applyCrashGesture') && heroSrc.includes("if (gesture === 'wave') return applyRedCarpetWave(hero, age);"), 'skinnedHero: flinch implemented and wave reuses the existing red-carpet wave');
ok(heroSrc.includes('export function applyCrashFace') && heroSrc.includes('export function clearCrashFace') && heroSrc.includes('export function resetCrashOverlays') && heroSrc.includes('crashFace'), 'skinnedHero: blink/brow face overlay exists and is cleaned up with the instance');
ok(!/LANDING_CUE/.test(mainSrc), 'main: old immediate LANDING_CUE speech path removed');
ok(/if \(game\.crashCue\) \{\s*const crash = noteCrashHit\(game\.crashCue, \{\s*at: simTime,\s*rank,\s*surface:/.test(mainSrc) && mainSrc.includes("recordEvent('crashAntic'") && mainSrc.includes("recordEvent('crashReaction'") && mainSrc.includes("recordEvent('crashFlinch'"), 'main: shared table drives landings and records antic, reaction and flinch events');
ok(/audio\.thump\(rank, part\.name, surface === 'water' \? 'water' : 'road'\);\s*\/\/ Phase 07: the material hit sound above always lands first/.test(mainSrc), 'main: material hit sound lands before the comeback is scheduled');
ok(mainSrc.indexOf("audio.performanceCue(fired.voice, 1)") > mainSrc.indexOf('function updateTurn'), 'main: comeback voice fires from the live quiet-gap check');
ok((mainSrc.match(/onApply: applyReplayOverlay/g) || []).length === 2, 'main: both replay entry points pass the visual overlay hook');
ok((replaySrc.match(/state\.onApply/g) || []).length >= 3 && /state\.onApply = meta\.onApply/.test(replaySrc), 'replay: studio stores and calls onApply after the pose is applied');
const applyEv = mainSrc.slice(mainSrc.indexOf('function applyReplayEvent'), mainSrc.indexOf('function fire()'));
ok(applyEv.length > 100 && !/performanceCue|cancelSpeech|audio\.|addPoints|wallet|grant\(/.test(applyEv), 'replay: event handler stays visual and never plays voice, scores or pays currency');
const overlaySrc = mainSrc.slice(mainSrc.indexOf('function applyReplayOverlay'), mainSrc.indexOf('function applyReplayEvent'));
ok(overlaySrc.length > 100 && !/performanceCue|cancelSpeech|audio\.|addPoints|wallet|grant\(|recordEvent/.test(overlaySrc), 'replay: overlay reconstruction never plays voice, scores, pays currency or records events');
ok(!/applyCrashGesture\([^)]*position/.test(heroSrc) && !/crashRot\(hero, '[^']+', [^)]*\.position/.test(heroSrc), 'skinnedHero: crash gestures only rotate bones, never write a body position');

console.log(`\nCrash presentation: ${total - failed}/${total} checks passed`);
if (failed) process.exit(1);
