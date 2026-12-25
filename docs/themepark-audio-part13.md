# Part 13 — The park's sound

## What was wrong

The park had one bed of four noise layers and one ride voice at a time, played
every 0.42 s to whichever ride was nearest. Every ride used the same voice
whichever ride it was, nothing was panned by the camera, nothing got duller with
distance, and there was no crowd deeper than one band of noise. It sounded like
a set of sound effects, not a place.

Worse, the level's own update list held three entries that were not functions
(the two big coasters and the volcano racer are drawn, and driven, by their own
ride). The first entry threw on every frame, so the whole level stopped dead:
no animation, no render, a black screen. That is fixed: the list is filtered.

## The ambience

The theme park's bed is now six layers, each at its own distance, breathing at
its own rate and drifting across the field at its own rate:

| Layer | What it is |
| --- | --- |
| 780 Hz band | the near crowd: voices close enough to hear as voices |
| 560 Hz band | the wide body of the midway, one step further out |
| 220 Hz lowpass | the park's low wash: feet, compressors, the bass of a busy place |
| 1700 Hz band | children, off the path somewhere |
| 2700 Hz highpass | the PA poles and the ride brakes, a thin top that comes and goes |
| 1300 Hz band | the trees and the open sky at the fence |

On top of the layers the park fires its own palette every one to two and a half
seconds: chatter, adults, children, giggles, cheers, applause, a shout, a sigh, a
whistle, a rush of air, and five voices written for this park:

* **announce** — a two-tone PA chime, then a handful of syllables behind a
  mouth-sized lowpass. Too far away to make out, which is the point. Gated so it
  can only call once every nine seconds.
* **kidlaugh** — three to five falling pips: the one shape a laugh has that a
  synthesiser gets right.
* **ridescream** — somebody shouting on the way round a ride, with the crowd
  answering.
* **hawker** — a barker on the midway, a rising four-note shout.
* **bell** — a booth bell: somebody just won something.

## The room

The ambience and the announcements pass through a reverb tail generated in the
code: 1.6 seconds of decorrelated noise under a 2.6-power decay, built sample by
sample when the audio graph opens. It sits on a send at 30 per cent, so the dry
mix keeps its clarity and the park still has walls somewhere far away. Nothing is
sampled and nothing is licensed.

## The rides

Every attraction has its own voice, and each voice is built from the ride's own
mechanics:

| Ride | What you hear |
| --- | --- |
| Ferris wheel | slow motor, a cable creak as a cabin goes past |
| Ring and loop coaster | rumble, six rattles, the air pushed aside, three chain-lift ticks |
| Teacups | a music-box waltz over the platform motor |
| Carousel | an eight-note calliope tune, with a bass note under every other note |
| Swings (tower and mill) | a long airy sweep as the seats come round, the motor climbing |
| Drop tower | the carriage climbing, the brakes biting, the car banging into its stops, a scream off the top |
| Dodgem | an electric whine that surges, a soft bump |
| Funhouse | a wonky organ and the laugh the mirrors get out of you |
| Haunted manor | wind in the eaves, a hinge, something screaming far off |
| Midway games | a bell, a buzzer, a barker working the crowd |
| Prize booth | the till, then a squeak out of the plush shelf |
| Park express | four clacks and a two-tone whistle |
| Bandstand | a two-bar march, then it breathes |

The two big coasters are heard **where their train is**, not where their track
stands, so a lap passes you, fades, and comes back. Their stations keep a small
voice of their own so a stopped train still creaks while it waits.

## The mix

`mixRideHeard()` in `src/themepark.js` does the maths and `updateRideAudio()` in
`src/main.js` runs it every 0.32 s:

* every ride inside its own radius is heard, and a ride outside it is not heard
  at all;
* loudness falls with the **square** of the distance: two thirds of the way out
  is a fifth as loud, not a third;
* the top end goes with distance too: the cutoff runs from 9.9 kHz beside you to
  900 Hz at the edge of the radius, so a far ride is a dull thump;
* the side comes from the camera's right vector, not from the compass, so a ride
  on the left of the screen is on the left of the ear;
* only the three loudest get a voice, and each rides on a pitch wobble of ±4 per
  cent, so no two hits are the same;
* each ride is gated separately, so the same ride cannot machine-gun but two
  different rides can sound together.

The ambience class of the voice budget was raised from half the mix to 72 per
cent (17 voices at a limit of 24), because three rides plus a crowd need the
room. Everything is oscillators and noise buffers: no files, nothing to decode,
nothing to license.

## Checks

`test/theme-audio.mjs` (new, and part of `npm test`) proves:

* the bed is six layers deep, three of them drift across the field, five breathe
  at different rates, a low layer carries the bass and a children band sits above
  it, and no single layer is loud enough to mask the park;
* the bed can fire chatter, adults, children, giggles, child laughs, cheers, a PA
  announcement, a rider's shout, a barker and a bell;
* the park has a generated room (a convolver was built);
* all thirteen ride kinds are on the sound map, so no attraction borrows another
  one's voice, and both coaster stations have one;
* the mixer is louder and brighter close up than far away, drops a ride outside
  its radius, pans by the camera, keeps a ride at the very edge out of the mix,
  and never returns more than three voices;
* three rides can sound at the same time, one ride cannot retrigger inside its
  gate, and a ride with no level makes no sound;
* a distance cutoff really is applied to the filters of a far voice;
* the bed fires its new voices on its own timer and stops when it comes down.

The full suite, all four audits and the build pass. In the live game, standing in
the games lane produced two booth voices (level 0.58 near, 0.21 far, cutoffs of
6.2 kHz and 2.8 kHz), and the ambience reports `themepark`.
