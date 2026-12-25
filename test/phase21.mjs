// Phase 21 — OUCH Radio is one shared bar with three sibling controls, a short
// playlist drop-down (a sheet when space is short), playing-only equaliser
// motion, and the existing single audio owner.
import { readFileSync } from 'node:fs';

let failures = 0;
const ok = (cond, msg) => {
  if (!cond) {
    failures += 1;
    console.log('  FAIL:', msg);
  } else {
    console.log('  ok:', msg);
  }
};
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const menu = read('src/menu.js');
const css = read('style.css');
const audio = read('src/audio.js');
const main = read('src/main.js');

/* ---- markup: one shared row, three adjacent sibling buttons ---------------- */
const row = (menu.match(/<div class="music-row"[\s\S]*?<\/div>/) || [''])[0];
ok(row.length > 0, 'the radio row exists');
ok((row.match(/<button\b/g) || []).length === 3, 'the shared row holds exactly three buttons');
ok((row.match(/<\/button>/g) || []).length === 3, 'the three buttons close cleanly');
ok(!/<button\b[^>]*>[\s\S]*?<button\b/.test(row.replace(/<\/button>[\s\S]*?<button\b/g, '')), 'no button is nested inside another button');
const prevAt = row.indexOf('id="music-skip-prev"');
const pillAt = row.indexOf('id="music-pill"');
const nextAt = row.indexOf('id="music-skip-next"');
ok(prevAt >= 0 && pillAt > prevAt && nextAt > pillAt, 'previous, centre and next are in left-to-right order');
ok(/id="music-skip-prev"[^>]*aria-label="Previous song"/.test(row), 'previous has an accessible name');
ok(/id="music-skip-next"[^>]*aria-label="Next song"/.test(row), 'next has an accessible name');
ok(/id="music-pill"[^>]*aria-expanded="false"[^>]*aria-controls="music-panel"/.test(row), 'the centre button opens the playlist accessibly');
ok(row.includes('OUCH RADIO') && row.includes('id="music-pill-title"'), 'the centre shows OUCH RADIO and the track title');
ok(row.includes('music-jack-bars'), 'the bar carries a small equaliser');
ok(!menu.includes('id="music-prev"') && !menu.includes('id="music-next"'), 'the old duplicate prev/next controls are gone');

const panel = (menu.match(/<div class="music-panel hidden"[\s\S]*?<div class="title-mini">/) || [''])[0];
ok(panel.length > 0, 'the playlist panel exists');
ok(panel.includes('role="dialog"') && panel.includes('aria-labelledby="music-panel-title"'), 'the playlist is a labelled dialog');
ok(panel.includes('id="music-close"') && /aria-label="Close playlist"/.test(panel), 'the playlist has a close control');
ok(panel.includes('id="music-now-title"') && panel.includes('id="music-now-artist"'), 'the panel shows the playing song');
ok(panel.includes('id="music-list"') && panel.includes('id="music-mute"'), 'the panel holds the track list and mute');
ok(menu.includes('id="music-panel-backdrop"'), 'a backdrop exists for the short-screen sheet');

/* ---- behaviour: skip, open/close, Back, full accessible title, animation --- */
const fn = (menu.match(/function paintMusic\(\) \{[\s\S]*?\n  \}/) || [''])[0];
ok(fn.includes("classList.toggle('is-playing', !!now.playing)"), 'the bar tracks the real playing state');
ok(fn.includes("classList.toggle('is-muted', !!now.muted)"), 'the bar tracks muted state');
ok(/aria-label[\s\S]*now\.title[\s\S]*now\.artist/.test(fn), 'the centre aria label carries the full title and artist');
ok(fn.includes("setAttribute('title'"), 'the visual title exposes the full text on hover too');
ok(menu.includes('musicPaintedKey') && menu.includes('musicStateKey'), 'the fallback poll notices play, pause, mute and track changes');
ok(menu.includes('musicApi.subscribe(paintMusic)'), 'the radio updates immediately from the audio owner');
const setOpen = (menu.match(/const setMusicOpen = [\s\S]*?\n    \};/) || [''])[0];
ok(setOpen.includes("window.history.pushState") && setOpen.includes("window.history.back()"), 'opening and closing the playlist use a history entry');
ok(menu.includes("window.addEventListener('popstate'") && menu.includes('fromHistory: true'), 'Back closes the open playlist');
ok(menu.includes("e.key === 'Escape'") && menu.includes('setMusicOpen(false)'), 'Escape and the close controls close the playlist');
ok(menu.includes("musicClose.addEventListener('click', () => setMusicOpen(false))"), 'the close control closes the playlist');
ok(menu.includes("musicBackdrop.addEventListener('click', () => setMusicOpen(false))"), 'the sheet backdrop closes the playlist');
ok(menu.includes('const sheet = vh < 620 || rect.bottom > vh - 8 || rect.top < 8'), 'short or cramped screens switch to the sheet');
const skipNext = (menu.match(/if \(skipNext\) skipNext\.addEventListener\('click', \(\) => \{[\s\S]*?\}\);/) || [''])[0];
const skipPrev = (menu.match(/if \(skipPrev\) skipPrev\.addEventListener\('click', \(\) => \{[\s\S]*?\}\);/) || [''])[0];
ok(skipNext.length > 0 && !skipNext.includes('setMusicOpen'), 'next skips once without opening the list');
ok(skipPrev.length > 0 && !skipPrev.includes('setMusicOpen'), 'previous skips once without opening the list');
ok(/row\.setAttribute\('aria-label', `\$\{track\.title\} by \$\{track\.artist\}`\)/.test(menu), 'every track row exposes its full title and artist');
ok(menu.includes("if (name !== 'title') closeMusicPanel({ focus: false })"), 'leaving the title closes the playlist');
ok(!menu.includes('new Audio('), 'the menu never creates its own audio element');

/* ---- CSS: shared surface, playing-only motion, wrapped titles, sheet -------- */
const cssRow = (css.match(/\.music-row \{[\s\S]*?\n\}/) || [''])[0];
ok(cssRow.includes('display: grid') && cssRow.includes('grid-template-columns: 46px minmax(0, 1fr) 46px'), 'the row is one shared grid surface');
ok(cssRow.includes('overflow: hidden') && cssRow.includes('border-radius: 14px'), 'the child buttons live inside one clipped surface');
ok(css.includes('.music-row::before') && css.includes('.music-row::after'), 'subtle neon edges are drawn on the shared row');
const bars = (css.match(/^\.music-jack-bars i \{[\s\S]*?\n\}/m) || [''])[0];
ok(bars.includes('animation: none'), 'the equaliser is still by default');
ok(css.includes('.music-pill.is-playing:not(.is-muted) .music-jack-bars i'), 'the equaliser only animates while playing and audible');
ok(css.includes('@media (prefers-reduced-motion: reduce)') && css.includes('animation: none !important'), 'reduced motion stops the equaliser');
const trackTitle = (css.match(/\.music-track-title \{[\s\S]*?\n\}/) || [''])[0];
ok(trackTitle.includes('white-space: normal') && trackTitle.includes('overflow: visible') && trackTitle.includes('overflow-wrap: anywhere'), 'the longest track title wraps and stays readable');
ok(css.includes('.music-panel.is-sheet') && /\.music-panel\.is-sheet \{[\s\S]*?position: fixed/.test(css), 'the short-screen playlist is a fixed sheet');
ok(css.includes('.music-panel-backdrop') && css.includes('position: fixed'), 'the sheet sits over a dimmed overlay');
ok(!/\.music-track-title \{[^}]*text-overflow: ellipsis/.test(css), 'no stale ellipsis rule fights the wrapped list title');
ok((css.match(/grid-template-columns: 44px minmax\(0, 1fr\) 44px/g) || []).length >= 2, 'the outer and 320 px tiers keep 44 px end targets');

/* ---- one audio owner: notifications, background pause, level policy -------- */
const mount = (audio.match(/function mountTrack\(\) \{[\s\S]*?\n  \}/) || [''])[0];
ok(mount.includes('if (trackEl) return true;') && (mount.match(/new Audio\(/g) || []).length === 1 && mount.includes('trackEl = el;'), 'the playlist owns exactly one audio element, built once');
ok(audio.includes('subscribe: (fn) =>') && audio.includes('musicListeners.add(fn)'), 'the audio owner publishes state changes');
ok(audio.includes('function notifyMusic()'), 'audio changes notify the radio bar');
ok(audio.includes("addEventListener('visibilitychange'") && audio.includes('resumeMusicOnVisible'), 'backgrounding pauses and resumes the one playlist element');
ok(audio.includes("try { trackEl.pause(); }") && audio.includes('if (musicOn && trackEl && trackEl.paused) trackResume();'), 'returning from the background resumes without restarting');
ok(audio.includes('function stopMenuMusic') && /paused, not destroyed|next menu carries on/.test(audio), 'menu music keeps its place when stopped for gameplay');
ok(main.includes('subscribe: (fn) => audio.music.subscribe(fn)'), 'main passes the audio subscription to the menu');
ok(main.includes('audio.stopMenuMusic(0.5)') && main.includes('app.playing = true'), 'gameplay entry still stops the menu song');
ok(main.includes('audio.startParkMusic()') && main.includes('audio.startDailyMusic()'), 'level-specific music policy is unchanged');

console.log(`\nPhase 21 radio: ${failures ? 'FAILED' : 'PASS'}`);
if (failures) process.exit(1);
