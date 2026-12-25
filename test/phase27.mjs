// Phase 27 — How to Play lesson artwork, controls and accurate copy; Options
// neon sliders. Pure rules are tested by importing the running modules, and
// the live gesture/UI paths are checked in the browser evidence alongside this.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { aimFromDrag, aimSpeed, aimDirection } from '../src/aim.js';
import { waterOuch, worldSlamRefund, bounceLift } from '../src/ouch.js';
import { createScoring } from '../src/scoring.js';
import { ctrlDemo, CONTROL_DEMO_STILLS } from '../src/controlDemo.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const menu = read('src/menu.js');
const main = read('src/main.js');
const replay = read('src/replay.js');
const css = read('style.css');

let checks = 0;
let failures = 0;
function ok(cond, msg) {
  checks += 1;
  if (!cond) { failures += 1; console.log('  FAIL:', msg); }
}
function eq(a, b, msg) { ok(a === b, `${msg} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`); }
function section(src, start, end) {
  const a = src.indexOf(start);
  if (a < 0) return '';
  const b = src.indexOf(end, a + start.length);
  return b < 0 ? src.slice(a) : src.slice(a, b);
}

/* ---------------------------------------------------- 1. demo artwork/contract */
const kinds = ['fling', 'aim', 'steer', 'swim', 'lunge', 'look', 'score'];
{
  for (const kind of kinds) {
    const html = ctrlDemo(kind);
    ok(html.length > 4000, `${kind}: rendered demo markup exists`);
    ok(html.includes('<svg class="ctrl-anim"'), `${kind}: has the animated SVG layer`);
    ok(html.includes('class="finger"') && html.includes('class="finger-rig"'), `${kind}: illustrated finger rig present`);
    ok(html.includes('class="finger-body"'), `${kind}: finger body present`);
    ok(html.includes('class="finger-hand"'), `${kind}: partial hand present`);
    ok(html.includes('class="pad"'), `${kind}: rounded pad present`);
    ok(html.includes('class="nail"'), `${kind}: nail present`);
    ok(html.includes('class="joint-first"'), `${kind}: first joint crease present`);
    ok(html.includes('class="finger-shadow"'), `${kind}: soft cast shadow present`);
    ok(html.includes('class="touch-marker"') && html.includes('class="touch-scale"'), `${kind}: touch marker sits on screen`);
    ok(html.includes('class="touch-ring"') && html.includes('class="contact-point"'), `${kind}: subtle ring and one contact point present`);
    ok(!/class="touch"/.test(html), `${kind}: old abstract pointer is gone`);
    ok(html.includes(`data-stills="${Array.isArray(CONTROL_DEMO_STILLS[kind]) ? CONTROL_DEMO_STILLS[kind].join(',') : ''}"`), `${kind}: three still-frame times are attached`);
    eq((html.match(/data-stills="([^"]+)"/)?.[1] || '').split(',').length, 3, `${kind}: reduced motion gets touch, action and result stills`);
    ok((html.match(new RegExp(`id="fingerShape${kind}"`, 'g')) || []).length === 1, `${kind}: one finger clip path`);
  }
  for (const kind of ['swim', 'look', 'lunge']) {
    const html = ctrlDemo(kind);
    eq((html.match(/class="pip(?:\s|")/g) || []).length, 4, `${kind}: OUCH meter carries four pips`);
  }
  ok(ctrlDemo('nope') === '', 'unknown lesson renders nothing');
}

/* ------------------------------------------------------ 2. markup and wording */
const hints = section(menu, '<section class="screen" data-screen="hints">', '<section class="screen challenges"');
{
  const order = [...hints.matchAll(/data-lesson="([a-z]+)"/g)].map((m) => m[1]);
  eq(order.join(','), kinds.join(','), 'the seven lessons keep their original order');
  for (const kind of kinds) {
    const row = section(hints, `data-lesson="${kind}"`, kind === 'score' ? '<div class="screen-foot-spacer"' : '<div class="ctrl" data-lesson=');
    ok(row.includes(`data-ctrl-replay="${kind}"`), `${kind}: has its own replay button`);
    ok(row.includes(`data-ctrl-toggle="${kind}"`), `${kind}: has its own pause/play button`);
    ok(row.includes('class="ctrl-tool ctrl-replay"') && row.includes('class="ctrl-tool ctrl-toggle"'), `${kind}: tool buttons have stable classes`);
    ok(row.includes('aria-label="Replay') && row.includes('aria-pressed="false"'), `${kind}: buttons carry accessible labels and toggle state`);
    ok(row.includes(`\${ctrlDemo("${kind}")}`), `${kind}: row keeps its phone diagram`);
  }
  const fling = (hints.match(/fling\"[\s\S]*?<p class=\"ctrl-txt\">([^<]+)<\/p>/) || [])[1] || '';
  ok(fling.includes('further you pull, the harder the launch'), 'FLING copy still states pull strength in plain words');
  const aim = (hints.match(/aim\"[\s\S]*?<p class=\"ctrl-txt\">([^<]+)<\/p>/) || [])[1] || '';
  ok(aim.includes('camera swings with the sling') && aim.includes('body flies where you aim'), 'AIM copy states camera swing and flight heading');
  const steer = (hints.match(/steer\"[\s\S]*?<p class=\"ctrl-txt\">([^<]+)<\/p>/) || [])[1] || '';
  ok(steer.includes('hold and drag to steer the flight') && steer.includes('left, right, up or down') && steer.includes('Let go to stop steering'), 'STEER copy matches the held relative drag and release');
  const swim = (hints.match(/swim\"[\s\S]*?<p class=\"ctrl-txt\">([^<]+)<\/p>/) || [])[1] || '';
  ok(swim.toLowerCase().includes('drag a little, then hold on the side of the screen') && swim.toLowerCase().includes('let go to stop'), 'SWIM copy describes the drag-then-hold on the screen side and the release');
  ok(swim.includes('Dragging slowly or holding is free') && swim.includes('quick flick spends 1 OUCH on a power stroke'), 'SWIM copy distinguishes free paddling from a one-charge power stroke');
  ok(hints.includes('FREE HOLD · OUCH 4/4'), 'SWIM row shows the OUCH meter as unchanged');
  const lunge = (hints.match(/lunge\"[\s\S]*?<p class=\"ctrl-txt\">([^<]+)<\/p>/) || [])[1] || '';
  ok(lunge.includes('swipe anywhere to lunge') && /four OUCH charges/i.test(lunge) && lunge.includes('fewer charges left, the weaker the lunge'), 'LUNGE copy states swipe, four charges and the fading lunge');
  ok(lunge.includes('Hitting props') && lunge.includes('being hit by moving objects') && lunge.includes('hard slams into walls or the deck') && lunge.includes('hard water landings restore OUCH'), 'LUNGE copy names every impact that restores OUCH');
  ok(lunge.includes('Repeated hits on the same object pay less'), 'LUNGE copy notes the per-object payout fade');
  ok(hints.includes('SWIPE −1 · IMPACT +OUCH'), 'LUNGE row flags the spend and the refund');
  const look = (hints.match(/look\"[\s\S]*?<p class=\"ctrl-txt\">([^<]+)<\/p>/) || [])[1] || '';
  ok(look.includes('hold still, then drag to swing the camera') && look.includes('costs no OUCH'), 'LOOK copy describes a stationary hold then free camera drag');
  ok(look.includes('On the ground, a quick tap or swipe is a lunge instead'), 'LOOK copy keeps the quick ground swipe as a lunge');
  ok(hints.includes('HOLD, THEN DRAG · FREE'), 'LOOK row flags the free camera drag');
  const score = (hints.match(/score\"[\s\S]*?<p class=\"ctrl-txt\">([^<]+)<\/p>/) || [])[1] || '';
  ok(score.includes('Hit props hard') && score.includes('Consecutive solid hits in a short window build a combo multiplier'), 'SCORE copy matches the timed combo rule');
  ok(score.includes('new objects and named chains pay bonuses') && score.includes('bombs and vehicle drags'), 'SCORE copy matches the bonus, bomb and drag rules');

  ok(!hints.includes('never costs an Ouch'), 'stale SWIM wording ("never costs") is removed');
  ok(!hints.includes('hands points back'), 'stale LUNGE wording ("hands points back") is removed');
  ok(!hints.includes('keep the body moving for drag points'), 'stale SCORE drag wording is removed');
  ok(!hints.includes('Chain different objects for multipliers'), 'stale SCORE combo wording is removed');
  ok(!hints.includes('A quick tap or swipe is a lunge.'), 'unqualified LOOK tap/swipe wording is removed');
  ok(hints.includes('class="ctrl-extra"') && hints.includes('PAUSE AND RETRY') && hints.includes('REPLAY'), 'extra controls block covers pause, retry and replay');
  ok(hints.includes('scroll the mouse wheel, to spin the body') && hints.includes('A press held still first swings the camera instead'), 'AIM and STEER copy name the spin and the hold-still camera rule');
  ok(hints.includes('With no OUCH left on the ground, drag straight away') && hints.includes('camera pulls in before a wall or a solid prop'), 'LOOK copy names the free drag at zero OUCH and the camera collision rule');
  ok(!menu.includes('Drag the empty sky before you pull'), 'level hints no longer promise a look drag during aim');
}

/* -------------------------------------------------------- 3. live input rules */
{
  const L = CONFIG.launch;
  const reach = 180;
  const shortPull = aimFromDrag(0, reach * 0.25, reach);
  const longPull = aimFromDrag(0, reach * 0.9, reach);
  ok(shortPull.power > 0 && shortPull.power < longPull.power, 'pull strength: a longer pull gives more power');
  eq(aimFromDrag(0, reach * 2, reach).power, L.overReach, 'pull strength: power caps at the real overReach');
  eq(L.overReach, 1, 'pull strength: this build caps at 100%');
  ok(aimSpeed(longPull.power) > aimSpeed(shortPull.power), 'pull strength: release speed rises with power');
  const left = aimFromDrag(-90, 60, reach);
  const right = aimFromDrag(90, 60, reach);
  ok(left.yaw > 0 && right.yaw < 0 && Math.abs(left.yaw + right.yaw) < 1e-9, 'sideways aim: left and right pulls mirror the yaw');
  ok(Math.abs(left.yaw) <= L.yawRange + 1e-9, 'sideways aim: yaw stays inside yawRange');
  const dLeft = aimDirection(left.yaw, left.pitch);
  const dRight = aimDirection(right.yaw, right.pitch);
  ok(Math.sign(dLeft.z) !== Math.sign(dRight.z), 'sideways aim: the flight direction turns with the yaw');
  eq(CONFIG.camera.yawFollowAim, 1, 'sideways aim: the camera follows the aim yaw');
  eq(CONFIG.camera.aimSide, 0, 'aim camera: the lens sits on the lane axis, so the rig and the way ahead stay centred on every map');
  ok(main.includes('cam.yaw = CONFIG.camera.aimYawBias + yaw * CONFIG.camera.yawFollowAim'), 'sideways aim: updateAim applies the same camera follow while dragging');

  const air = CONFIG.air;
  ok(air.steerAccel > 0 && air.liftAccel > 0 && air.fullDeflectPx > 0 && air.minY > 0, 'midair steering: air tuning exists');
  const airFn = section(main, 'function applyAirControl(h)', '/* ---------------------------------------------------------------- scoring */');
  ok(airFn.includes('(steer.x - steer.x0) / CONFIG.air.fullDeflectPx') && airFn.includes('(steer.y - steer.y0) / CONFIG.air.fullDeflectPx'), 'midair steering: drag is measured relative to the touch start');
  ok(airFn.includes('-fz * nx * CONFIG.air.steerAccel') && airFn.includes('fx * nx * CONFIG.air.steerAccel'), 'midair steering: sideways drag pushes along camera right');
  ok(airFn.includes('-ny * CONFIG.air.liftAccel'), 'midair steering: dragging up pushes up and dragging down pushes down');
  ok(main.includes('if (e.pointerId === steer.id) {\n    steer.id = null;\n    return;\n  }'), 'midair steering: releasing the finger stops the steer');

  const swipeFn = section(main, 'function releaseSwipe(e)', 'function onPointerCancel');
  ok(CONFIG.ouch.swipeMaxDuration === 1600 && CONFIG.ouch.swipeMinDistance === 22, 'ground lunge / water flick: thresholds are the documented 1600 ms and 22 px');
  ok(swipeFn.includes('if (water && elapsed > CONFIG.ouch.waterFlickMs) return false;'), 'water: a slow drag stays the free stroke (no charge)');
  ok(swipeFn.includes('if (distance < CONFIG.ouch.swipeMinDistance) {') && swipeFn.includes('if (water) return false;'), 'water: a short tap costs nothing');
  ok(swipeFn.includes('dx = 0;\n    dy = -1;\n    distance = 1;'), 'ground lunge: a quick tap becomes a forward lunge');
  ok(swipeFn.includes('game.ouch -= 1;') && swipeFn.includes('hud.setOuch(game.ouch);'), 'ground lunge and power stroke spend exactly one OUCH');
  ok(swipeFn.includes('level.swimKick(wx, wz, lungePower);') && swipeFn.includes("splash(pp, wet.surface, 'POWER STROKE!');"), 'water: a quick flick fires the power stroke result');
  ok(swipeFn.includes('const used = Math.min(CONFIG.ouch.max - game.ouch, CONFIG.ouch.powerByLunge.length - 1);'), 'ground lunge: the lunge tier follows the remaining OUCH meter');
  ok(CONFIG.ouch.max === 4 && CONFIG.ouch.start === 4, 'ground lunge: four OUCH charges start the run');
  ok(CONFIG.ouch.powerByLunge.every((v, i, a) => i === 0 || v < a[i - 1]), 'ground lunge: each tier is weaker than the last');
  ok(bounceLift(0) > bounceLift(1) && bounceLift(1) > bounceLift(2), 'ground lunge: the hop also fades with each successful lunge');
  ok(CONFIG.ouch.waterFlickMs === 320 && CONFIG.ouch.waterFlickMs < CONFIG.ouch.swipeMaxDuration, 'water: the flick window is real and shorter than a ground swipe');
  ok(swipeFn.includes('ragdoll.nudge(wx, wz, lungePower * CONFIG.ouch.waterKickImpact') && CONFIG.ouch.waterKickSpeed > 0, 'water: the paid flick uses the real swim-kick nudge');

  const swimFn = section(main, 'function swimHeading()', 'function canNudge()');
  ok(swimFn.includes('const halfW = Math.max(1, window.innerWidth) * 0.5;') && swimFn.includes('(steer.x - halfW) / halfW'), 'free swim: direction is measured from the screen centre');
  ok(swimFn.includes('CONFIG.swim.deadZone') && swimFn.includes('CONFIG.swim.fullAt'), 'free swim: centre dead zone and edge ramp are applied');
  ok(swimFn.includes('if (steer.id === null) return null;'), 'free swim: lifting the finger stops the stroke');
  ok(section(main, 'function canNudge()', '/* ------------------------------------------------------ CHALLENGE ARENA */').includes('return !!inWaterBody();'), 'free swim: water is a swimmable surface even at zero charge');
  ok(section(main, 'function onPointerDown(e)', 'function onPointerMove(e)').includes("swipe = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), water: true, deck: false };"), 'water: pointer down arms the free paddle and the flick check together');

  ok(CONFIG.camera.lookHoldMs === 170 && CONFIG.camera.lookSlopPx === 12, 'camera look: the stationary hold and slop are real values');
  const holdFn = section(main, 'function armLookHold(', 'function cancelLookHold()');
  ok(holdFn.includes('}, CONFIG.camera.lookHoldMs);') && holdFn.includes('orbit.id = pointerId;'), 'camera look: a still press becomes the free camera orbit');
  ok(holdFn.includes('if (swipe && swipe.id === pointerId) swipe = null;') && holdFn.includes('if (steer.id === pointerId) steer.id = null;'), 'camera look: the hold wins over a lunge or paddle');
  ok(holdFn.includes('orbit.x = at.x;') && holdFn.includes('orbit.y = at.y;'), 'camera look: the orbit starts from the held point');
  const upFn = section(main, 'function onPointerUp(e)', 'function releaseSwipe(e)');
  ok(upFn.indexOf('if (e.pointerId === orbit.id)') >= 0 && upFn.indexOf('if (e.pointerId === orbit.id)') < upFn.indexOf('if (swipe && e.pointerId === swipe.id) releaseSwipe(e);'), 'camera look: releasing an orbit never reaches the lunge handler');
  const orbitFn = section(main, 'if (e.pointerId === orbit.id) {', '}\n}\n\nfunction onPointerUp');
  ok(orbitFn.includes('orbit.yaw -=') && !orbitFn.includes('game.ouch'), 'camera look: the camera drag does not touch OUCH');
  ok(main.includes('armLookHold(e.pointerId, e.clientX, e.clientY, deck);'), 'camera look: the hold is armed on the deck and in the air/water');
  ok(CONFIG.camera.collisionMargin > 0 && CONFIG.camera.collisionNear > 0, 'camera collision: margin and near values are real');
  const clipFn = section(main, 'function clipCamera(', 'function updateCamera(');
  ok(clipFn.includes('world.castRay(') && clipFn.includes('collider.isSensor()') && clipFn.includes('camClipOwn.has(parent.handle)'), 'camera collision: one ray skips sensors and the flyer\'s own limbs');
  ok(section(main, 'function updateCamera(', 'function updateMotionFx(').includes('clipCamera(camClipOrigin, camera.position, camera.position);'), 'camera collision: the chase and orbit camera use the clip');
  const rclip = section(replay, 'function clearReplayCamera(', 'function placeCamera()');
  ok(rclip.includes('state.viewClear(clipFrom, out) !== false') && rclip.includes('for (let i = 0; i < 7; i += 1)'), 'replay camera: orbit and free camera bisect against the visible scene');
  const rgest = section(replay, "el.stage.addEventListener('pointermove'", 'function dropPointer(e)');
  ok(rgest.includes('enterFree();\n      state.yaw -= dx * 0.007;'), 'replay camera: a one-finger drag takes manual control, so the orbit is not pulled back');

  ok(JSON.stringify(CONFIG.ouch.refundTable) === JSON.stringify([4, 2, 1, 0]), 'OUCH refunds: the per-object table is 4/2/1/0');
  ok(waterOuch(0) === 0 && waterOuch(CONFIG.ouch.waterSoftFall - 0.1) === 0, 'OUCH refunds: a gentle water entry pays nothing');
  eq(waterOuch(CONFIG.ouch.waterSoftFall), 1, 'OUCH refunds: a 5 m/s water landing pays one');
  eq(waterOuch(CONFIG.ouch.waterHardFall), 2, 'OUCH refunds: an 11 m/s water landing pays two');
  eq(worldSlamRefund({ closing: CONFIG.ouch.worldMinSpeed - 0.1, now: 5, lastAt: -99 }), 0, 'OUCH refunds: a soft wall/deck touch pays nothing');
  eq(worldSlamRefund({ closing: CONFIG.ouch.worldMinSpeed, now: 5, lastAt: -99 }), 1, 'OUCH refunds: a hard wall/deck slam pays one');
  eq(worldSlamRefund({ closing: 9, now: 5, lastAt: 4.8 }), 0, 'OUCH refunds: the wall/deck cooldown prevents farming');
  const refundFn = section(main, 'function refundOuch(prop, x, y)', 'function refundWaterOuch(fall, at)');
  ok(refundFn.includes('CONFIG.ouch.refundTable[Math.min(prop.hits') && refundFn.includes('game.ouch = Math.min(CONFIG.ouch.max, game.ouch + refund);'), 'OUCH refunds: hitting an object hands its table share back up to the cap');
  const bumpFn = section(main, 'function bumpFrom(prop, speed = 0)', 'function worldImpactSpeed(');
  ok(bumpFn.includes('CONFIG.ouch.bumpMinSpeed') && bumpFn.includes('refundOuch(prop') && CONFIG.ouch.bumpMinSpeed === 0.35, 'OUCH refunds: a moving object hitting the body hands OUCH back');
  const worldFn = section(main, 'function bumpFromWorld(part, closing = 0)', 'function bumpFromNpc(npc)');
  ok(worldFn.includes('worldSlamRefund({ closing, now: simTime, lastAt: worldBumpAt })') && worldFn.includes('game.ouch = Math.min(CONFIG.ouch.max, game.ouch + refund);'), 'OUCH refunds: a hard map slam hands one OUCH back');
  ok(section(main, 'function registerHit(prop, part)', 'function flashWord(').includes('refundOuch(prop, screen.x, screen.y - 42);'), 'OUCH refunds: a scored prop hit hands OUCH back');
  ok(section(main, 'function refundWaterOuch(fall, at)', 'function bumpFrom(prop, speed = 0)').includes('const amount = waterOuch(fall);'), 'OUCH refunds: hard water landings use the waterOuch table');
  ok(section(main, 'if (wet.enter) {', '} else if (wet.climb) {').includes('refundWaterOuch(wet.fall, at);'), 'OUCH refunds: water entry calls the refund in the live loop');
}

/* --------------------------------------------------------- 4. combo scoring */
{
  const sc = createScoring(CONFIG, 'downtown');
  const firstLight = sc.impact({ time: 9, id: 'cone0', type: 'cone', speed: 1.5, strength: 0.15, qualify: false });
  ok(firstLight.comboCount === 0 && firstLight.multiplier === 1, 'combo: a light touch does not start a multiplier');
  const a = sc.impact({ time: 10, id: 'crate1', type: 'crate', speed: 9, strength: 0.8, qualify: true });
  ok(a.comboCount === 1 && a.multiplier === 1, 'combo: the first solid hit starts at x1');
  const b = sc.impact({ time: 10.5, id: 'bin1', type: 'bin', speed: 9, strength: 0.8, qualify: true });
  ok(b.comboCount === 2 && Math.abs(b.multiplier - 1.5) < 1e-9, 'combo: a second solid hit inside the window reaches x1.5');
  const c = sc.impact({ time: 11, id: 'crate2', type: 'crate', speed: 9, strength: 0.8, qualify: true });
  ok(c.comboCount === 3 && Math.abs(c.multiplier - 2) < 1e-9, 'combo: the third solid hit reaches x2');
  ok(b.oneOff > 0 && c.oneOff > 0, 'combo: new objects and new types add one-off bonuses');
  const late = sc.impact({ time: 20, id: 'cone1', type: 'cone', speed: 9, strength: 0.8, qualify: true });
  ok(late.comboCount === 1 && late.multiplier === 1, 'combo: the multiplier resets after the window closes');
  const light = sc.impact({ time: 20.4, id: 'cone2', type: 'cone', speed: 1.5, strength: 0.15, qualify: false });
  ok(light.comboCount === 1 && light.multiplier === 1, 'combo: a light touch does not build the multiplier');
  const chain = sc.chain({ time: 20.5, key: 'crate1+bin1' });
  ok(chain.points > 0 && chain.total === 1, 'combo: named chains pay a bonus');
  const again = sc.chain({ time: 20.6, key: 'crate1+bin1' });
  ok(again.points === 0, 'combo: the same chain pair never pays twice');
  ok(CONFIG.score.combo.minStrength === 0.5 && CONFIG.score.combo.window === 3 && CONFIG.score.minImpactSpeed === 1.4, 'combo: strength, window and hard-hit gate match the wording');
  ok(CONFIG.score.awards.chain > 0 && CONFIG.score.dragPoints > 0 && CONFIG.score.dragStep > 0, 'SCORE: chain bonuses and vehicle drag points exist');
}

/* ----------------------------------------------------- 5. options / styles */
{
  const opts = section(menu, '<section class="screen" data-screen="options">', '<section class="screen" data-screen="hints">');
  ok(/id="opt-bright" type="range" min="60" max="150" value="100"/.test(opts), 'OPTIONS: brightness is a native range over 60–150 (over 100% supported)');
  ok(/id="opt-sound" type="range" min="0" max="100" value="85"/.test(opts), 'OPTIONS: sound is a native range over 0–100');
  ok(/id="opt-music" type="range" min="0" max="100" value="55"/.test(opts), 'OPTIONS: music is a native range over 0–100');
  ok(opts.includes('id="opt-quality"') && opts.includes('id="opt-mute"') && opts.includes('id="opt-test"') && opts.includes('id="opt-reset"'), 'OPTIONS: graphics, mute, Test Sound and Reset Defaults remain');
  ok(/<label class="opt(?: opt-slider)?">[\s\S]*?opt-bright[\s\S]*?<\/label>/.test(opts), 'OPTIONS: the range stays wrapped in its label for native semantics');
  ok(!opts.includes('role="slider"') && !opts.includes('tabindex="-1"'), 'OPTIONS: no fake slider role or removed keyboard focus');

  const paint = section(menu, 'function paintSlider(input, out) {', 'const brightVal = document.getElementById');
  ok(paint.includes('Number(input.min') && paint.includes('Number(input.max') && paint.includes('((v - min) / (max - min)) * 100'), 'OPTIONS: fill maps the real min and max');
  ok(paint.includes("input.style.setProperty('--fill'") && paint.includes('.toFixed(2)'), 'OPTIONS: the fill percentage is written from the same value');
  ok(menu.includes('paintSlider(bright, brightVal);') && menu.includes('paintSlider(sound, soundVal);') && menu.includes('paintSlider(music, musicVal);'), 'OPTIONS: all three sliders paint their fill');
  eq((opts.match(/class="opt opt-slider"/g) || []).length, 3, 'OPTIONS: the three slider rows have the compact-width layout class');
  ok(menu.includes("bright.addEventListener('input'") && menu.includes("sound.addEventListener('input'") && menu.includes("music.addEventListener('input'"), 'OPTIONS: all three sliders update live on input');
  ok(menu.includes("onBrightness(saved.brightness / 100);") && main.includes('canvas.style.filter = `brightness(${v})`;'), 'OPTIONS: brightness above 100% reaches the canvas filter');
  ok(menu.includes("localStorage.setItem('ouch.options'") && menu.includes("const saved = (() => {"), 'OPTIONS: values are still saved and restored');
  ok(menu.includes("if (reset) {") && menu.includes("optSay('SETTINGS RESET');") && menu.includes("bright.value = '100';") && menu.includes("sound.value = '85';") && menu.includes("music.value = '55';"), 'OPTIONS: Reset Defaults restores the three sliders');
  ok(menu.includes("if (isMuted) {") && menu.includes("optSay('ALL SOUND IS OFF — TAP ON TO HEAR IT');") && menu.includes("optSay(`TESTING AT ${Math.round(saved.sound ?? 85)}%`);"), 'OPTIONS: mute and Test Sound feedback is preserved');
  ok(menu.includes("mute.addEventListener('click', toggleMute);") && menu.includes('paintMute();'), 'OPTIONS: the shared mute control is preserved');
  ok(menu.includes("quality.addEventListener('change'") && menu.includes("onQuality(saved.quality);"), 'OPTIONS: graphics selection is preserved');

  const rangeCss = section(css, '/* ---- options: vivid slim neon fill on quiet dark rails', '@media (max-height: 560px)');
  ok(/\.opt-ctl input\[type="range"\]\s*\{[\s\S]*?height:\s*44px/.test(rangeCss), 'OPTIONS CSS: the range box is 44px tall for a large invisible hit area');
  ok(rangeCss.includes('background-size: 100% 6px, 100% 6px, 100% 6px'), 'OPTIONS CSS: the rail and fill are slim 6px strips');
  for (const hex of ['#ff3d8b', '#ff8a3d', '#ffe14a', '#6dff8a', '#24e7ff', '#6d8bff']) {
    ok(rangeCss.includes(hex), `OPTIONS CSS: multicolour neon track includes ${hex}`);
  }
  ok(rangeCss.includes('var(--fill') && rangeCss.includes('#0c141d'), 'OPTIONS CSS: the fill follows --fill and the quiet dark rail covers the rest');
  ok(/::-webkit-slider-thumb\s*\{[\s\S]*?width:\s*24px;[\s\S]*?height:\s*24px;/.test(rangeCss), 'OPTIONS CSS: WebKit thumb is a bright 24px round knob');
  ok(/::-moz-range-thumb\s*\{[\s\S]*?width:\s*24px;[\s\S]*?height:\s*24px;/.test(rangeCss), 'OPTIONS CSS: Firefox thumb is a bright 24px round knob');
  ok(rangeCss.includes('margin-top: -9px') && rangeCss.includes('::-webkit-slider-runnable-track'), 'OPTIONS CSS: the WebKit thumb is centered on the slim rail');
  ok(rangeCss.includes('::-moz-range-track'), 'OPTIONS CSS: Firefox track is styled too');
  ok(css.includes('font-variant-numeric: tabular-nums') && /\.screen\[data-screen="options"\] \.opt-val\s*\{[\s\S]*?flex:\s*0 0 46px;[\s\S]*?width:\s*46px;/.test(css), 'OPTIONS CSS: percentage values use a stable tabular width');
  ok(css.includes(':focus-visible') && rangeCss.includes('input[type="range"]:focus-visible'), 'OPTIONS CSS: keyboard focus is visible');
  ok(rangeCss.includes('@media (max-width: 380px)') && rangeCss.includes('.opt.opt-slider') && rangeCss.includes('flex-wrap: wrap'), 'OPTIONS CSS: compact screens put the label above a full-width track');
  ok(rangeCss.includes('.opt-slider .opt-ctl input[type="range"] { min-width: 0; }'), 'OPTIONS CSS: the compact track can use the full row');

  const controlsCss = section(css, '/* ---- how to play: taller demo card, controls below the words', '/* ---- demonstration artwork and timing');
  ok(/\.ctrl-tool\s*\{[\s\S]*?min-width:\s*44px;[\s\S]*?min-height:\s*44px;/.test(controlsCss), 'OPTIONS CSS: lesson buttons keep 44×44 touch targets');
  ok(controlsCss.includes('.ctrl.is-paused .ctrl-toggle .ico-play') && controlsCss.includes('.ctrl.is-still .ctrl-tool'), 'OPTIONS CSS: pause/play and still-frame controls have visible states');
  ok(css.includes('.ctrl-demo { aspect-ratio: 72 / 96; }') && css.includes('.ctrl-demo-badge'), 'OPTIONS CSS: taller demo card and pause/still badge exist');
  ok(menu.includes('function initControlDemos') || menu.includes('restartHintsDemos'), 'LESSONS: menu wires lesson controls');
  ok(menu.includes('restartCtrlRow(row)') && menu.includes("demo.classList.add('is-reset')"), 'LESSONS: replay restarts the CSS loop');
  ok(menu.includes("demo.classList.toggle('is-paused', state.paused)") && menu.includes("demo.style.setProperty('--still-at'"), 'LESSONS: pause and reduced-motion still stepping are wired');
  ok(!/state\.paused = !state\.paused;\s+paintCtrlRow\(row\);\s+if \(!state\.paused\) restartCtrlRow\(row\);/.test(menu), 'LESSONS: resuming continues the loop instead of restarting it');
  ok(menu.includes('if (name === \'hints\') restartHintsDemos();'), 'LESSONS: opening How to Play starts the demos from the approach');

  for (const kind of kinds) {
    ok(css.includes(`.ctrl-demo.${kind} { --dur:`), `CSS: ${kind} has its own loop duration`);
    ok(css.includes(`@keyframes p27${kind[0].toUpperCase()}${kind.slice(1)}Finger`), `CSS: ${kind} animates the fingertip through the phases`);
    ok(css.includes(`.${kind} .touch-marker { animation-name:`), `CSS: ${kind} moves the contact ring with the finger`);
    ok(css.includes(`.${kind} .touch-scale { animation-name:`), `CSS: ${kind} animates the touch ring on contact`);
  }
  const reduced = section(css, '@media (prefers-reduced-motion: reduce) {\n  .ctrl-demo .ctrl-anim *', '/* ---- options: vivid slim neon fill');
  ok(reduced.includes('animation-play-state: paused !important;') && reduced.includes('animation-delay: var(--still-at, -2s) !important;'), 'CSS: reduced motion pauses the loop into still frames');
  ok(!reduced.includes('animation: none'), 'CSS: reduced motion keeps the frame poses instead of flattening the art');
  const timing = section(css, '/* ---- demonstration artwork and timing', '.ctrl-demo .finger {');
  ok(timing.includes('animation-iteration-count: infinite;') && timing.includes('animation-fill-mode: both;'), 'CSS: demo loops share infinite fill-mode both animation settings');
  ok(css.includes('.ctrl-demo.is-paused .ctrl-anim * { animation-play-state: paused !important; }'), 'CSS: pause really stops every animated layer');
  ok(css.includes('.ctrl-demo.is-reset .ctrl-anim * { animation: none !important; }'), 'CSS: replay resets the loop cleanly');
}

if (failures) {
  console.log(`\nFAILED: ${failures} of ${checks} Phase 27 checks failed`);
  process.exit(1);
}
console.log(`Phase 27: ${checks} checks passed (lessons, copy, live input rules, scoring, Options sliders, CSS).`);
