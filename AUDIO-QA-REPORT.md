# AUDIO QA REPORT — play test, 5 December 2026

What was actually played, what the engine was seen doing while it was played, and
what is still unverified.

## How it was tested

Two full turns were played in the browser on the dev build — one in **Urban
Jungle (Downtown)**, one in **Splash City (Waterpark)** — by dragging and
releasing the sling and letting the ragdoll run into the street and the park.

The cloud browser renders this scene at about 2 fps, which stretches a four-second
flight into minutes and would have made the test meaningless. For the play test
only, `renderer.render` was stubbed out so the simulation and the audio graph ran
at 60 fps. Nothing else in the game was altered; every sound in the results below
came from the game's own collision, physics and timing code.

Instrumentation: `bank.play` plus 36 engine entry points were wrapped and logged
with wall-clock timestamps and requested delays, then the master was metered with
an analyser **after** the limiter and soft clipper.

## Results by area

| Area | Played, and what was heard in the log |
| --- | --- |
| Slingshot load / launch | `sling:latch` → `sling:release` → `sling:thump` → `air:whoosh` → `voice:scream`, each once, in that order |
| Character movement / ragdoll | `body:roll` ×2, `body:slide`, `body:land`, `body:bounce`, 51 synth knocks (gated at 95 ms light / 40 ms heavy) |
| Impacts | `impacts:soft_m` ×6, `impacts:punch_h` ×2, `impacts:punch_m`, `impacts:wood_m/l` in the park |
| Consecutive collisions | **0 duplicate triggers of the same key within 80 ms** once scheduled delays are counted, across both turns |
| Environmental destruction | `breaks:*` and `dst:*` layers fired on the same contacts as their impacts |
| Urban Jungle ambience | 5 layers attached; traffic events `uj:car`, `uj:bus`, `veh:pass`, `uj:jack`, `uj:siren`, `uj:bell` |
| Train | full sequence: `uj:bell` → `uj:warn` → `uj:train` ×3 (0.1 s / 3.4 s / 5.2 s / 7.2 s / 10.4 s) |
| Water park ambience | 5 layers attached (`crowd, kids, river, waves, pump`) |
| Wave pool | `waveBirth` ×4 → `wp:crash` ×6 + `wp:whistle` ×8 (staggered 0 / 0.42 / 0.84 s) + splash |
| Lazy river | `river` layer running; `water:splash` ×3 and `voice:swim` ×3 from the pool contacts |
| Water slides | `setSlideWater` driven every frame on the slide; `body:slide` + splash on exit |
| Explosions | heavy boom: `fx:heavy` ×2 (30 ms apart) + `fx:far` + `fx:crackle` + `dst:rubble` |
| UI | `ui:click` per button, menu stings per screen |
| Character selection | 7 cues with distinct profiles: office, tourist, cast, nurse, drifter, gritty |
| Ouch Bucks purchase | unlock confirmed: `cash:note` + `cash:flip`, balance 98,200 → 92,200, ownership 2 → 3 |
| Rewards / results | `results` fired once per turn; `reward` / `challenge` fire from mission completion |

**Levels.** Master peak during play: −17 dBFS with 0 clipped samples across the
turn; a heavy explosion peaks about −3.4 dBFS, roughly 9 dB over the ambience bed.

## Bugs found by playing, and fixed

1. **Ducking undid the whole rebalance.** `updateAmbienceGain()` still wrote a
   hard-coded `0.85` while the bus was now balanced at `0.58`. The first explosion
   of a turn therefore pushed the street back up by 3 dB and left it there. Now
   both the creation path and the duck path read `MIX_REFERENCE`, verified live:
   menu 0.29, gameplay 0.58, duck 0.238, restore 0.58.
2. **Street events played on the effects bus.** A train horn, bus or siren was
   landing at gameplay volume while browsing characters, over the menu music.
   Street events now play on the ambience bus, and menus run the street at half
   level (`setMenuMode`), so the horn arrives behind the menu, not through it.
3. **The ambience bus ignored menu mode until a sound played.** It was written
   once at creation and never recalculated, so a menu opened before the first
   sound got full street level. It now goes through `updateAmbienceGain()`.

Minor, left alone: `setFlight` is still called on every frame after a turn ends.
The flight level is 0 at that point, so it is silent — wasteful, not audible.

## Not verified

- **I cannot hear the result.** Everything above is the engine's behaviour and the
  meters, not a judgement of whether the street sounds like a street or the
  splinter sounds like splinters.
- Timbre, mix appeal, and whether any single take is the wrong choice for its
  object are ear questions. Repetition was checked numerically (same take twice
  inside 80 ms), not by listening for the sense that something loops.
- The cloud browser is not a phone: speaker loudness, Bluetooth latency and
  battery cost of decoding 258 files were not measured. File size was.
- Mission rewards were verified by direct call, not by completing a challenge in
  a real turn.
