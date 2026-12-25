# Phase 18 — Audio and visual polish audit

Date: 23 December 2026

Scope: all existing sound effects, music and visual effects: menu music, gameplay music, button sounds, character voice lines, impact sounds, explosion sounds, environmental audio, volume controls, mute settings, audio during pause, audio during replay and audio after returning to the menu. Also lighting, shadows, materials, textures, particles and visual effects.

No commit, push or deploy was made. Existing uncommitted changes from earlier phases were kept.

## Method

- Source review of `src/audio.js`, `src/samples.js`, `src/level-ambience.js`, `src/audio-library.js`, `src/main.js`, `src/menu.js`, `src/effects.js`, `src/dust.js`, `src/city.js`, `src/site.js`, `src/park.js`, `src/themepark.js`, `src/config.js`, `src/gfx.js`, `src/timeOfDay.js` and the audio tests in `test/`.
- Live browser checks in the dev preview, full-browser mode, desktop Chromium with software rendering, viewport 460 × 754 (the tab's size). Audio was judged from the engine's live state (`audio.state()`, `debug()`, `parkMusicState()`, `dailyMusicState()`, `ambienceKind()`, `music.now()`), from a spy on `window.speechSynthesis`, and from the options/pause/title DOM. No physical phone, tablet, GPU or speaker was used.
- Node checks: 12 focused tests, then the full `unit` group (72 tests), then `npm run build`.
- Screenshots for the visual review: `tmp/p18-waterpark-aim.png`, `tmp/p18-downtown-aim.png`, `tmp/p18-themepark-aim.png`, `tmp/p18-themepark-disc-zoom.png`, `tmp/p18-hq-downtown.png`, `tmp/p18-hq-downtown-zoom.png`, `tmp/p18-title-after-quit.png`.

## Audio — what was found before changes

| Area | Observed behaviour | Verdict |
| --- | --- | --- |
| Menu music | The title plays the radio playlist (`audio.music.now().playing === true`, one `<audio>` element built once, `mountTrack()`). The playlist fades out for a level and resumes where it stopped on return. | OK |
| Gameplay music | Water park: the park band is a synth loop on its own bus, owned by the level. Daily Launch: its own track on its own bus. Street and theme park: no level music, only the bed and rides. | Bug 1 below |
| Button sounds | `onUiTap` (capture phase, `src/main.js:3175`) sends every button press to `audio.ui('tap'|'select'|'back'|'start'|'pause')`; title and pause buttons also break glass; the Options TEST SOUND calls `audio.ui('start')`. UI bus is under the master gain. | OK |
| Character voice lines | Bystander lines go through `speak()` (browser speech synthesis); recovery lines through `performanceCue()` (speech or synth fallback). `speak()` called `speechSynthesis.speak()` with `u.volume = 1` and never checked mute or volume. | Bug 2 below |
| Impact sounds | `audio.hit()` → recorded sample bank (`punch`, `wood`, `metal`, `glass`, `plate`, `generic`) with synth fallbacks; `mix` voice policy limits voices and gates repeats; crowd reactions are gated every 5.2 s. | OK |
| Explosion sounds | `audio.boom`/`fireworkBurst`/`fireworkLaunch`/`fireworkFinale` route through the same mix policy and limiter. Covered by `boom` and `mix` tests. | OK |
| Environmental audio | `src/level-ambience.js`: street → `startAmbient()`, water park → `startParkAmbience()` + park band, theme park and Daily Launch → `startCustomAmbience(bed)`. The bed is dimmed to half on any menu screen (`setMenuMode`), to 0.29 observed. | Bug 1 below |
| Volume controls | Options sliders call `setVolume`, `setMusicVolume`; master gain = `muted ? 0 : volume` into limiter → soft clipper (ceiling 0.98). Options wiring re-checked live. | Speech part in Bug 2 |
| Mute settings | Options mute, title speaker and pause speaker are one switch (`toggleMute` → `onMute` → `audio.setMuted`). Master gain goes to 0; `stopPerformanceCue()` ran. Speech was not cancelled. | Bug 2 below |
| Audio during pause | Pause (`openPause`) stops flight audio and freezes blast chains; bed is dimmed (0.29), park band keeps playing, playlist stays off. Observed live: `state: paused`, `screen: pause`, `park {on:true, playing:true}`, `playlist.playing:false`. | OK |
| Audio during replay | `applyReplayEvent` is visual only (no audio); a recorded gag line uses `replayVoice()` with a speed/gap/scrub gate and `cancelReplayVoice()` on seek/reset. Covered by `crash-presentation` and `phase12-best-moment` tests. | OK (tests + source, not live) |
| Audio after returning to menu | Quit to Menu from the water park left the park band playing while the title playlist also played: `park {on:true, playing:true}` and `playlist.playing:true` at the same time. Opening a water park title page fresh also started the park band at the first tap, under the title playlist. | Bug 1 below |

### Bug 1 — the water park band played over the menu (two music tracks at once)

Cause: `quitToMenu()` in `src/main.js` only called `audio.stopFlight()`. `audio.stopParkMusic()` and `audio.stopDailyMusic()` existed but were never called from `main.js`. Also `startAmbience()` started the park band whenever the bed started, including on a page that opens on the title screen.

Fix in `src/main.js`:

- New `startLevelMusic()` next to `startAmbience()`: starts the Daily track on Daily Launch, and the park band when the level's bed is `park`. Called from `startPlaying()` right after `audio.stopMenuMusic(0.5)` and `app.playing = true`, so the band starts with the run.
- `startAmbience()` still starts the park bed, but only starts `audio.startParkMusic()` when the page opens straight into play (`AUTO_START`), not on a menu page.
- `quitToMenu()` (same-level branch) now calls `audio.stopParkMusic()`, `audio.stopDailyMusic()`, `audio.cancelSpeech()` and `audio.stopPerformanceCue()` after `audio.stopFlight()`. The bed stays under the title at the low menu level, like the street. Challenge and Daily Launch still leave by a full page navigation, so their audio ends with the page.

### Bug 2 — speech ignored mute, volume and the volume slider reaching zero

Cause: browser speech synthesis sits outside the Web Audio graph, so the master gain cannot reach it. `speak(gender)` used `u.volume = 1` and no mute check. `performanceCue()` speech branches (`found-the-exit` and the twenty `RECOVERY_LINES`) scaled `u.volume` by cue gain only, not by the player's volume.

Fix in `src/audio.js`:

- `speak()` returns at once when `muted` or `volume <= 0.001`, and sets `u.volume = Math.max(0.05, Math.min(1, volume))`.
- `performanceCue()` returns false at `volume <= 0.001` (after the existing `!ctx || muted` guard, which a test checks as text). Both speech branches set `u.volume = Math.max(0.05, Math.min(1, 0.9 * g * volume))`.
- `setMuted(true)` now also calls `cancelSpeech()` (the line `if (muted) stopPerformanceCue();` is kept as written because a test checks it). `setVolume(v)` with `v <= 0.001` calls `stopPerformanceCue()` and `cancelSpeech()`.

The synth fallback (no speech voice) was not changed; it already rides the master gain.

## Visual review — what was observed

| Area | Observation |
| --- | --- |
| Water park aim (low quality, 460 × 754) | Pool, water, flumes, palms, lighthouse, clouds, gulls, sling rig and HUD look consistent. Scene audit: 3185 meshes, 445 materials, 173 transparent, 0 bad opacity, 0 NaN vertices. Fog `#d8e9f5` 120–540, sky and light levels consistent with day. |
| Downtown aim (low quality, 460 × 754) | Street, buildings, vehicles, gulls, props, sling, skyline and clouds look consistent. Fog `#d3e5f1` 105–520. |
| Downtown aim (HIGH quality, shadows on, `tmp/p18-hq-downtown.png`, zoom `tmp/p18-hq-downtown-zoom.png`) | `renderer.shadowMap.enabled true`, PCF shadow map 1024, tone mapping ACES, exposure 1.06. Shadow edges on the road and under the sling are soft but clean; no obvious shadow acne, striping or missing shadows. Lights: hemi `#dff1ff` 1.55, key `#fff2d9` 3.15 (casts), rim `#a6c3dd` 0.72, hero and blast point lights off at aim (intensity 0, visible false). 1306 draw calls, 651 408 triangles. |
| Theme park night aim (low quality, 460 × 754) | Castle, lit rides, moon, stars, sling and HUD look consistent. The large pale grey circle left of the castle was identified as the World Showcase sphere in `buildDistantParks()` (radius 20 at x 269, z −58, colour `0x9fb2c8` with cyan seam rings). It is a deliberate distant landmark, not a stray mesh or a broken material. It still reads a little like a second moon at night, but it is designed that way and was left unchanged to avoid redesigning the backdrop. |
| Painted sign textures | Live scene audit of the downtown scene found 4 painted sign planes from `src/site.js` (`SITE ENTRANCE`, `DANGER`, two more boards) whose `CanvasTexture` had no colour space set (`''`), unlike every other canvas colour map in the city (`city.js`, `boardTexture()`). Same omission in `signTexture()` in `src/themepark.js` (stall sign and `OUCH PARK` sign). Those textures were treated as linear and so displayed lighter and less saturated than the painted colours. |
| Particles and pooled effects | `src/effects.js` (10 shockwave rings, 26 grit sparks) and `src/dust.js` (48 puffs) are fixed pools of sprites, hidden on expiry, reset by `clear()`, no per-impact allocation. Textures are soft white dots/rings; colour is set per hit. No leak or left-visible sprite was found in the code. |
| Materials and other maps | 0 invalid opacities, 0 NaN vertex positions in the audited scenes. `park.js` water normal map has no colour space on purpose (normal data, not colour). After the fix, all 340 canvas maps in the downtown scene report `colorSpace = 'srgb'` (14 basic, 247 Lambert, 79 standard). |

### Fix — sign colour space

- `src/site.js` `paintBoard()`: `if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;`
- `src/themepark.js` `signTexture()`: the same line.

This is a one-line colour-management correction per file, same pattern as `boardTexture()` and `city.js`. Sign colours are now decoded like all other colour maps. I checked the change by reading the live material state (all canvas maps `srgb`); I did not take a before/after close-up of a sign.

## Browser evidence after changes

All checks on fresh pages of the dev preview, after the edits.

| Check | Observed result |
| --- | --- |
| Water park title page, before first tap (`?level=waterpark&diag=1`) | `screen: splash`, playlist playing false, park `{on:false, playing:false}`. |
| Same page after first key press | `screen: title`, playlist `playing:true` (Elizabeth (Instrumental)), park `{on:false, playing:false}`, `kind: 'park'`, `ambGain: 0.29`, `menuMode: true`. Only one music source. |
| PLAY from the title (title → Characters PLAY → Levels PLAY → loading tap) | `state: aim`, park `{on:true, playing:true}`, `kind: 'park'`, `ambGain: 0.58`, `menuMode: false`, playlist `playing:false`. |
| Pause | `state: paused`, `screen: pause`, park `{on:true, playing:true}`, `ambGain: 0.29`, playlist `playing:false`. |
| QUIT TO MENU → confirm | `screen: title`, `state: menu`, park `{on:false, playing:false}`, daily `{on:false, playing:false}`, `kind: 'park'`, `ambGain: 0.29`, `menuMode: true`, playlist `playing:true`. No double music. Screenshot `tmp/p18-title-after-quit.png`. |
| PLAY again from the title | `state: aim`, park `{on:true, playing:true}`, `ambGain: 0.58`, playlist `playing:false`. |
| Downtown run (`?play=1&level=downtown&diag=1`, HIGH quality) | `state: aim`, `kind: 'street'`, bed on, `ambGain: 0.58`, park off, daily off, playlist off; shadows on. |
| Speech: muted + `audio.hit('npc')` | 0 utterances sent to `speechSynthesis.speak`. |
| Speech: volume 0.05 + `audio.hit('npc')` | Utterance sent with `volume: 0.05` ("Are you crazy?"). |
| Speech: volume 0.85 + `audio.hit('npc')` | Utterance sent with `volume: 0.85`. |
| Speech cue at volume 0.85: `performanceCue('north-now')` | Utterance "That’s north now." sent with `volume: 0.765` (0.9 × 1 × 0.85). |
| Volume 0 + `hit('npc')` + `performanceCue('north-now')` | 0 new utterances. |
| `setMuted(true)` and `setVolume(0)` after a line started | `speechSynthesis.cancel` called once in each case. |
| Options UI (`?menu=options&diag=1`) | Mute button: `muted` false → true (`OFF`, `aria-pressed=true`) → false (`ON`). Sound slider 30 → `volume 0.3`, label `30%`; 0 → `volume 0`; back to 85 → `volume 0.85`. Music slider 20 → label `20%`; restored to 55. Options restored to the previous saved values afterwards. |

## Checks run

| Check | Result |
| --- | --- |
| `node --check src/audio.js`, `src/main.js` | OK |
| Focused tests: `audio`, `mix`, `music`, `ambience`, `audio-memory`, `scream`, `theme-audio`, `audio-lazy`, `phase21`, `phase26`, `flyer-performance`, `crash-presentation` | All passed. The first run failed one text check in `flyer-performance` (`if (muted) stopPerformanceCue()`); the guard was rewritten to keep that exact line and the test then passed 1070/1070. |
| `node test/run-all.mjs --group unit --json tmp/p18-unit.json` | 72 tests: 72 passed, 0 failed, 0 timed out (38.6 s). Log `tmp/p18-unit.log`. |
| `npm run build` | OK, built in 11.09 s. Only the usual chunk-size warning. Log `tmp/p18-build.log`. |

## Limits and not checked

- No sound was heard on a device. The audio checks are state and spy based.
- Audio during replay, the Daily Launch track, the lift music, and button sounds were checked by source review and the existing tests, not by live browser actions in this phase.
- Impact and explosion visuals were not played live this phase; their code paths and the existing tests were reviewed. Particle behaviour was checked by reading `effects.js` and `dust.js`.
- Visual checks used software rendering at 460 × 754. Theme park high-quality shadows, gallery and roster previews, and real phone frame rate were not captured this phase.
- The World Showcase sphere on the theme park horizon still looks like a pale globe at night. It is intentional art and was left unchanged.
- The arrival flourish (`audio.arrive`) still belongs to the start of a level's bed, so on a page opened on the menu it plays when the bed is first unlocked and the park band no longer starts on the menu.

## Backups

Before editing, copies were saved in `tmp/p18-backup/`:

- `audio.js`
- `main.js`
- `site.js`
- `themepark.js`

Screenshots and logs from this phase are in `tmp/p18-*.png`, `tmp/p18-*.log` and `tmp/p18-unit.json`.
