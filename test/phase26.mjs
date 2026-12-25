// Phase 26 — compact, usable Pause card; frozen paused run; confirmed exits;
// one sound switch; exact return from How to Play and Replay; scoped restart.
// Source and stylesheet contracts; the browser evidence covers the live paths.
import { readFileSync } from 'node:fs';

let failures = 0;
let checks = 0;
const ok = (cond, msg) => {
  checks += 1;
  if (!cond) {
    failures += 1;
    console.log('  FAIL:', msg);
  } else {
    console.log('  ok:', msg);
  }
};
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const menu = read('src/menu.js');
const main = read('src/main.js');
const css = read('style.css');
const section = (src, start, end) => {
  const a = src.indexOf(start);
  if (a < 0) return '';
  const b = src.indexOf(end, a + start.length);
  return b < 0 ? src.slice(a) : src.slice(a, b);
};
const count = (src, re) => (src.match(re) || []).length;

const pauseMarkup = section(menu, '<section class="screen pause"', '  </section>\n\n  <!-- The credit roll');
const pauseCss = section(css, '/* ================================================= PHASE 26 · PAUSE CARD', '\n/* The pause screen is the one menu');
const showPause = section(main, 'function openPause()', 'function restartLevel()');
const pauseInfo = section(main, 'function pauseInfo()', 'function openPause()');
const resumeFn = section(main, 'function resumeGame()', 'function restartLevel()');
const restartFn = section(main, 'function restartLevel()', 'function quitToMenu()');
const quitFn = section(main, 'function quitToMenu()', '/** graphics preset from the options screen */');
const chainSrc = section(main, 'function chainNearbyExplosives(', 'function clearBlastChains()');
const clearChainFn = section(main, 'function clearBlastChains()', '/** Only a blast opens a shop');
const explodeStart = section(main, 'function explode(prop, chainDepth = 0) {', 'const at = prop.body.translation()');
const pauseClicks = section(menu, "const pz = e.target.closest('[data-pause]');", 'if (e.target.closest(\'[data-play]\'))');

/* ------------------------------------------------------------ pause markup */
{
  ok(pauseMarkup.length > 0, 'the pause screen is present');
  ok(/<div class="title-logo pause-logo" role="img" aria-label="OUCH">[\s\S]*?<span class="n n1">O<\/span><span class="n n2">U<\/span><span class="n n3">C<\/span><span class="n n4">H<\/span>/.test(pauseMarkup),
    'the pause header carries the real OUCH sign, not a plain text wordmark');
  ok(pauseMarkup.includes('class="pause-heading" id="pause-title">PAUSED</h2>'),
    'a clear Paused heading labels the card');
  ok(pauseMarkup.includes('aria-labelledby="pause-title"'), 'the pause dialog is labelled by the heading');
  ok(pauseMarkup.includes('id="pause-title"') && pauseMarkup.includes('class="title-logo pause-logo"'),
    'the compact sign and heading share the card header');

  const actions = [...pauseMarkup.matchAll(/data-pause="([a-z]+)"/g)].map((m) => m[1]);
  ok(actions.length === 6, 'the pause card has exactly six actions');
  ok(actions.includes('resume') && actions.includes('replay') && actions.includes('restart')
    && actions.includes('hints') && actions.includes('challenges') && actions.includes('quit'),
    'all six pause actions keep their stable data-pause hooks');
  ok(actions.length === 6 && !/<section class="screen pause"[\s\S]*<section class="screen pause"/.test(menu), 'no duplicate pause action markup exists elsewhere in the menu');

  const primary = section(pauseMarkup, '<div class="pause-primary">', '<div class="pause-grid">');
  const grid = section(pauseMarkup, '<div class="pause-grid">', '<p class="pause-note"');
  ok(primary.includes('data-pause="resume"') && primary.includes('data-pause="quit"'),
    'Resume and Quit are grouped as the immediate primary row');
  ok(grid.includes('data-pause="replay"') && grid.includes('data-pause="restart"')
    && grid.includes('data-pause="hints"') && grid.includes('data-pause="challenges"'),
    'Replay, Restart, How to Play and Challenge Arena form the secondary grid');
  ok(primary.indexOf('data-pause="resume"') < primary.indexOf('data-pause="quit"'),
    'Resume sits before Quit in the primary row');
  ok(grid.indexOf('data-pause="replay"') < grid.indexOf('data-pause="restart"')
    && grid.indexOf('data-pause="restart"') < grid.indexOf('data-pause="hints"')
    && grid.indexOf('data-pause="hints"') < grid.indexOf('data-pause="challenges"'),
    'the secondary actions keep a tidy reading order');
  ok(/pause-btn pause-btn-resume/.test(pauseMarkup), 'Resume has its own prominent class');
  ok(pauseMarkup.includes('<span class="tbtn-label">RESUME</span>')
    && pauseMarkup.includes('<span class="tbtn-label">REPLAY THIS RUN</span>')
    && pauseMarkup.includes('<span class="tbtn-label">RESTART LEVEL</span>')
    && pauseMarkup.includes('<span class="tbtn-label">HOW TO PLAY</span>')
    && pauseMarkup.includes('<span class="tbtn-label">CHALLENGE ARENA</span>')
    && pauseMarkup.includes('<span class="tbtn-label">QUIT TO MENU</span>'),
    'all six controls use the requested labels');

  ok(/class="mute-btn pause-mute"[\s\S]*?aria-pressed="false"[\s\S]*?<span class="mute-state" aria-hidden="true">ON<\/span>/.test(pauseMarkup),
    'the pause sound toggle is a real speaker control with a visible ON/OFF state');
  ok(pauseMarkup.includes('title="All sound: same switch as Options"'),
    'the pause sound toggle says it is the same switch as Options');
  ok(pauseMarkup.includes('aria-describedby="pause-replay-reason"')
    && pauseMarkup.includes('id="pause-replay-reason">LAUNCH FIRST</span>'),
    'Replay is described by its initial brief reason before footage exists');

  ok(pauseMarkup.includes('id="pause-confirm" role="alertdialog" aria-modal="true" aria-labelledby="pause-confirm-title" aria-describedby="pause-confirm-text"'),
    'the destructive exit confirmation is a labelled modal alertdialog');
  ok(pauseMarkup.includes('id="pause-confirm-cancel"') && pauseMarkup.includes('KEEP PLAYING'),
    'the confirmation defaults to a safe Keep Playing control');
  ok(pauseMarkup.includes('id="pause-confirm-yes"') && pauseMarkup.includes('id="pause-confirm-title"') && pauseMarkup.includes('id="pause-confirm-text"'),
    'the confirmation has a dynamic title, copy and confirm button');
}

/* ------------------------------------------------------------ pause logic */
{
  ok(pauseInfo.includes('replayRecorder.current') && pauseInfo.includes('canReplay: !!clip'),
    'Replay availability is read live from the recording in progress');
  ok(pauseInfo.includes("replayReady: 'WATCH THIS RUN'") && pauseInfo.includes("replayReason: 'LAUNCH FIRST'"),
    'Replay exposes one ready label and one short unavailable reason');
  const paint = section(menu, 'function paintPause()', 'function closePauseConfirm(');
  ok(paint.includes('replayBtn.disabled = !ready') && paint.includes("replayBtn.setAttribute('aria-disabled', ready ? 'false' : 'true')"),
    'paintPause disables Replay and reflects aria-disabled while there is no clip');
  ok(paint.includes("replayBtn.title = ready ? 'Watch this run from the start' : 'Replay unavailable until a launch is recorded'"),
    'the disabled Replay button explains why it is unavailable');
  ok(paint.includes('reason.textContent = ready') && paint.includes('WATCH THIS RUN') && paint.includes('LAUNCH FIRST'),
    'paintPause swaps the sublabel between the ready label and the short reason');
  ok(pauseClicks.includes("if (pz.disabled || pz.getAttribute('aria-disabled') === 'true') return;"),
    'a disabled pause button cannot fire its handler');
  ok(pauseClicks.includes("if (what === 'replay')") && pauseClicks.includes('if (!onPauseReplay || onPauseReplay() === false)'),
    'Replay from pause opens the studio and falls back to the paused card when there is no clip');
  ok(pauseClicks.includes("if (what === 'restart' || what === 'quit')") && pauseClicks.includes('openPauseConfirm(what, pz);'),
    'Restart and Quit always open the confirmation before leaving the paused run');
  const confirm = section(menu, 'function openPauseConfirm(', '// A drag is not a tap.');
  ok(confirm.includes("if (yes) yes.textContent = restart ? 'RESTART LEVEL' : 'QUIT TO MENU';"),
    'the confirmation button names the actual destructive action');
  ok(confirm.includes('RESTART LEVEL?') && confirm.includes('QUIT TO MENU?'),
    'the confirmation asks a clear question for each exit');
  ok(confirm.includes('Your current run will be lost') && confirm.includes('This ends your current run on this map'),
    'both confirmations state what the player will lose');
  ok(confirm.includes("cancel.focus({ preventScroll: true })"),
    'focus starts on the safe Keep Playing control, not on the destructive button');
  const exit = section(menu, 'function performPauseExit(', 'function openPauseConfirm(');
  ok(exit.includes('closePauseConfirm({ restoreFocus: false });') && exit.includes('show(null);'),
    'confirming an exit closes the dialog and the pause screen first');
  ok(exit.includes("if (what === 'restart')") && exit.includes('onRestartLevel()') && exit.includes('onQuit()'),
    'the confirmed exit calls the scoped restart or quit callback');
  ok(menu.includes("if (e.key === 'Escape' && pauseConfirmAction)") && menu.includes('closePauseConfirm();'),
    'Escape cancels the confirmation before reaching other Escape handlers');
  ok(pauseClicks.includes("if (what === 'hints')") && pauseClicks.includes("returnTo = 'pause';")
    && pauseClicks.includes("originOf.hints = 'pause';"),
    'How to Play remembers that it was opened from the pause card');
  ok(pauseClicks.includes("if (what === 'challenges')") && pauseClicks.includes("originOf.challenges = 'pause';"),
    'Challenge Arena remembers that it was opened from the pause card');
  ok(menu.includes('function closePauseConfirm') && menu.includes('closePauseConfirm({ restoreFocus: false });'),
    'showing a screen closes any stale pause confirmation');
}

/* ------------------------------------------------------------- sound switch */
{
  const muteSrc = section(menu, "const muteButtons = [...document.querySelectorAll('.mute-btn')];", 'const toggleMute = () => {');
  ok(muteSrc.includes('const muteButtons = [...document.querySelectorAll(\'.mute-btn\')]'),
    'one sound-switch paint covers the title, pause and Options buttons');
  ok(muteSrc.includes('mute.textContent = isMuted ? \'OFF\' : \'ON\'')
    && muteSrc.includes("mute.setAttribute('aria-pressed', String(isMuted))")
    && muteSrc.includes("mute.classList.toggle('is-muted', isMuted)"),
    'the Options button and the saved switch share one state');
  ok(muteSrc.includes("const stateLabel = b.querySelector('.mute-state')")
    && muteSrc.includes("if (stateLabel) stateLabel.textContent = isMuted ? 'OFF' : 'ON';"),
    'the pause card visible ON/OFF label is updated by the same paint');
  ok(muteSrc.includes("b.setAttribute('aria-pressed', String(isMuted))")
    && muteSrc.includes("b.setAttribute('aria-label', isMuted ? 'Unmute all sound' : 'Mute all sound')"),
    'the pause switch keeps its pressed state and label in sync too');
  const toggle = section(menu, 'const toggleMute = () => {', '  paintMute();\n  if (onMute)');
  ok(toggle.includes('isMuted = !isMuted') && toggle.includes('saved.muted = isMuted') && toggle.includes('save()')
    && toggle.includes('paintMute()') && toggle.includes('onMute(isMuted)'),
    'toggling either switch saves the same option and repaints both');
  ok(menu.includes("for (const b of muteButtons) b.addEventListener('click', toggleMute);"),
    'every .mute-btn, including the pause one, uses the same toggle handler');
}

/* ---------------------------------------------------------- pause freezing */
{
  ok(showPause.includes('dropLiveInputForPause();'), 'opening pause drops every live gesture first');
  const drop = section(main, 'function dropLiveInputForPause()', 'function pauseInfo()');
  ok(drop.includes('cancelAimPull({ snap: true })') || showPause.includes('cancelAimPull'),
    'aiming pull is cancelled when pause opens');
  ok(drop.includes('cancelLookHold();') && drop.includes('aim.id = null') && drop.includes('spinId = null')
    && drop.includes('steer.id = null') && drop.includes('orbit.id = null') && drop.includes('airSteer.id = null')
    && drop.includes('airSteer.keys.clear()') && drop.includes('swipe = null')
    && drop.includes('if (airStick) airStick.hide();'),
    'aim, spin, steer, orbit, air steering, stick, look-hold and swipe are all cleared');
  ok(!showPause.includes('clearRideOwnership()'),
    'pausing does not clear ride ownership, so resuming in a seat cannot pay boarding twice');
  ok(showPause.includes('paused = true;') && showPause.includes('pausedFrom = game.state;')
    && showPause.includes("game.state = 'paused';"),
    'openPause saves the prior state and marks the game paused');
  ok(showPause.includes('audio.stopFlight();'), 'opening pause stops flight audio');
  ok(showPause.includes('freezeBlastChains();'), 'opening pause freezes queued chain-reaction fuses');
  const pausedFrame = section(main, "if (paused || game.state === 'menu') {", '// the theme park\'s rides turn on their own clock');
  ok(pausedFrame.includes('if (renderDirty)') && pausedFrame.includes('return;'),
    'the frame loop returns before physics, turn clock and camera once paused');
  ok(resumeFn.includes('paused = false;') && resumeFn.includes('game.state = pausedFrom;'),
    'resuming restores the exact state that was paused');
  ok(resumeFn.includes('resumeBlastChains();'), 'resuming re-arms the chain fuses that were frozen');
  ok(resumeFn.includes('renderDirty = true;'), 'resuming requests a fresh frame of the frozen scene');

  ok(chainSrc.includes('chainPending.set(other, entry)') && chainSrc.includes('armBlastChain(entry)'),
    'chain reactions are queued with their remaining fuse time');
  ok(chainSrc.includes('entry.chainDepth') && chainSrc.includes('other.chainQueued = true'),
    'each queued blast keeps its depth and prevents double queueing');
  const freeze = section(main, 'function freezeBlastChains()', 'function resumeBlastChains()');
  ok(freeze.includes('window.clearTimeout(entry.timer)') && freeze.includes('entry.remaining = Math.max(0, entry.remaining - (now - entry.started))'),
    'freezing a chain cancels timers and saves the fuse time left');
  const resumeChain = section(main, 'function resumeBlastChains()', 'function dropBlastChain(');
  ok(resumeChain.includes('if (entry.timer === null) armBlastChain(entry);'),
    'resuming re-arms only frozen fuses and does not duplicate live ones');
  const arm = section(main, 'function armBlastChain(entry) {', 'function freezeBlastChains()');
  ok(arm.includes('if (paused || (game.state !== \'live\' && game.state !== \'ending\')) return;'),
    'a chain fuse never fires while the run is paused');
  ok(explodeStart.includes('dropBlastChain(prop)'), 'an exploding prop is removed from the pending queue once');
  ok(clearChainFn.includes('chainPending.clear()') && clearChainFn.includes('entry.other.chainQueued = false'),
    'reset/quit cancels queued chains and clears their queued flags');
  ok(restartFn.length > 0 && main.includes('clearBlastChains();'), 'restart and quit use the shared chain cleanup');
  const tick = section(main, 'function updateTurn(h) {', 'function noteActivity()');
  ok(tick.includes('if (game.idleOut)') && tick.includes('game.grace = Math.max(0, game.grace - h);'),
    'the inactivity countdown still advances only inside the live turn clock');
  ok(pausedFrame.indexOf('paused || game.state') >= 0 && pausedFrame.indexOf('updateTurn') < 0,
    'the paused early return sits before the turn clock so the countdown is frozen');
}

/* ----------------------------------------------- restart scope and intro */
{
  ok(restartFn.includes('if (CHALLENGE)') && restartFn.includes('restartChallenge();'),
    'restart in a challenge stays in that challenge route');
  const chal = section(main, 'function restartChallenge()', '/* ---------------------------------------------------------------- turn flow */');
  ok(chal.includes('navigateToPlay(currentDestination());'),
    'a challenge restart navigates to the same destination and mode');
  ok(restartFn.includes('game.scoreTotal = 0;') && restartFn.includes('game.scoreLaunch = 0;')
    && restartFn.includes('game.turn = 0;'),
    'free and daily restarts reset only the run score and turn');
  ok(restartFn.includes('resetTurn(true, false, false);'),
    'restart puts props, people and vehicles back with the full reset');
  ok(!restartFn.includes('levelIntro') && !restartFn.includes('beginFreshSession')
    && !restartFn.includes('navigateToPlay'),
    'a free/daily restart does not rebuild the session or navigate');
  const reset = section(main, 'function resetTurn(', 'function executePendingRelease(');
  ok(!reset.includes('levelIntro.show') && !reset.includes('beginFreshSession'),
    'resetTurn never triggers the generic opening intro');
  ok(quitFn.includes('clearRideOwnership();') && quitFn.includes('clearBlastChains();'),
    'quit clears ride ownership and pending chain blasts');
  ok(!quitFn.includes('beginFreshSession'), 'quit to menu does not start a fresh play session behind the title');
  ok(main.includes('replayFromPause = true;') && main.includes('if (replayFromPause)')
    && main.includes('screens.showPause();'),
    'closing the replay opened from pause returns to the pause card');
  ok(main.includes('freezeBlastChains') && main.includes('resumeBlastChains'),
    'main wires the chain freeze and resume into the pause lifecycle');
}

/* ------------------------------------------------- music and pause layering */
{
  const music = section(main, 'onMenuMusic:', 'onLiftMusic:');
  ok(music.includes('if (app.playing) return;') && music.includes('audio.startMusic();'),
    'the menu song never starts while a run is playing');
  const screens = section(menu, 'const MUSIC_SCREENS = new Set([', ']);');
  ok(!screens.includes("'pause'"), 'pause is not a menu-music screen');
  ok(screens.includes("'hints'") && music.includes('if (app.playing) return;'),
    'opening How to Play from a paused run still cannot bring the menu song back');
  ok(menu.includes("document.body.classList.toggle('pause-open', name === 'pause');"),
    'the page marks the pause screen so the world can stay behind it');
  const appRuleIndex = css.indexOf('/* The pause screen is the one menu that keeps the frozen world behind it.');
  const appRule = appRuleIndex < 0 ? '' : css.slice(appRuleIndex);
  ok(appRule.includes('body.menu-open.pause-open #app') && appRule.includes('visibility: visible !important;')
    && appRule.includes('pointer-events: none !important;'),
    'the paused world remains visible and non-interactive behind the pause scrim');
  ok(menu.includes("document.body.classList.toggle('menu-open', !!name);"),
    'the HUD is still hidden by menu-open while the pause card is up');
}

/* ---------------------------------------------------------------- pause CSS */
{
  const scrim = section(pauseCss, '.screen[data-screen="pause"] {', '.screen[data-screen="pause"] .pause-card');
  ok(scrim.includes('radial-gradient') && scrim.includes('rgba(') && !/#0[0-9a-f]{5}/i.test(scrim),
    'the pause scrim is translucent rather than an opaque room');
  ok(!/backdrop-filter:\s*blur/.test(scrim.replace(/@media[\s\S]*$/, '')),
    'the pause scrim avoids backdrop blur on small or short screens');
  ok(/@media[^{]*min-width:\s*900px[^{]*min-height:\s*560px/.test(pauseCss),
    'backdrop blur is limited to displays wide and tall enough to afford it');
  ok(pauseCss.includes('grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr);'),
    'the primary row gives Resume more width than Quit');
  ok(pauseCss.includes('grid-template-columns: repeat(2, minmax(0, 1fr));'),
    'secondary actions use a clean two-column grid');
  ok(pauseCss.includes('min-height: 52px;') && pauseCss.includes('background: linear-gradient(180deg, #ffd166, #ff9a1f);'),
    'Resume is the largest, warmest control on the card');
  ok(pauseCss.includes('.pause-btn:disabled') || pauseCss.includes('.pause-btn.is-unavailable'),
    'the unavailable Replay control has a distinct disabled style');
  ok(pauseCss.includes('overflow-y: auto') || pauseCss.includes('overflow: auto') || pauseCss.includes('overflow-y:auto'),
    'the pause screen scrolls only when its content actually overflows');
  ok(/@media[^{]*max-height:\s*560px/.test(pauseCss) && /@media[^{]*max-width:\s*460px/.test(pauseCss),
    'short screens and narrow screens each get their own compact layout');
  ok(pauseCss.includes('safe-area-inset-top') && pauseCss.includes('safe-area-inset-bottom')
    && pauseCss.includes('safe-area-inset-left') && pauseCss.includes('safe-area-inset-right'),
    'the pause screen respects all four safe-area insets');
  ok(pauseCss.includes('env(safe-area-inset-bottom, 0px) + 8px') || pauseCss.includes('env(safe-area-inset-bottom, 0px) + 10px'),
    'the short-screen layout keeps its compact spacing inside the safe area');
  const confirmCss = section(pauseCss, '#pause-confirm', '.screen[data-screen="pause"] .pause-confirm-btn');
  ok(confirmCss.length > 0 || pauseCss.includes('.pause-confirm'), 'the confirmation dialog has its own styling');
  ok(pauseCss.includes('prefers-reduced-motion'), 'the pause card has reduced-motion handling');
}

console.log(`\nPhase 26: ${checks - failures}/${checks} checks passed`);
if (failures) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
