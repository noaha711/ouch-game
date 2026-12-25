# OUCH! sound credits

The full audit — every shipped file with its creator, source page, direct download
and licence, plus the sources that were evaluated and rejected — is in
[AUDIO-LICENSING-REGISTER.md](AUDIO-LICENSING-REGISTER.md).

Every audio file the game ships is **CC0 1.0** (public domain). No attribution is
legally required and no royalties are owed; the sources are listed here anyway so
the provenance of each recording is on the record.

The assets live in `public/audio/`, are indexed by the generated
`src/audio-library.js`, and are played by `src/samples.js`. `tools/build-audio-library.py`
is the pipeline that produced them from the downloaded packs (encode to MP3,
measure each file, write the index with its level-matching gain).

| Pack | Author | Licence | Used for | Files |
| --- | --- | --- | --- | --- |
| [Kenney Impact Sounds](https://kenney.nl/assets/impact-sounds) | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Material impacts (wood, metal, glass, plastic, soft body, fists), footsteps | 51 |
| [Kenney Interface Sounds](https://kenney.nl/assets/interface-sounds) | Kenney | CC0 1.0 | Menu taps, selects, back, confirmation, close | 15 |
| [Kenney Casino Audio](https://kenney.nl/assets/casino-audio) | Kenney | CC0 1.0 | Ouch Bucks changing hands (chips handling, stacking, laying) | 9 |
| [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | rubberduck | CC0 1.0 | Glass, metal and wood crashes, slams, an explosion, splashes | 28 |
| [75 CC0 breaking / falling / hit sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) | rubberduck | CC0 1.0 | Things coming apart: wood, glass, metal, rock, debris settling | 15 |
| [40 CC0 water / splash / slime SFX](https://opengameart.org/content/40-cc0-water-splash-slime-sfx) | rubberduck | CC0 1.0 | Body-into-water splashes, bubbles | 11 |
| [High traffic road sounds](https://opengameart.org/content/high-traffic-road-sounds) | IgnasD | CC0 1.0 | The street bed: real traffic under the synthesised city | 1 |
| [Outdoor pool atmosphere](https://bigsoundbank.com/outdoor-pool-atmosphere-s0434.html) | BigSoundBank | [CC0](https://bigsoundbank.com/licenses.html) | The water park bed: bathers, water, a summer day | 1 |
| [25 CC0 bang / firework SFX](https://opengameart.org/content/25-cc0-bang-firework-sfx) | rubberduck | CC0 1.0 | Small detonations, cannon blasts, pops and a crackle tail | 8 |
| BigSoundBank explosions (explosions, distant explosions, fireworks, a glass burst, a canister popping) | Joseph SARDIN | [CC0](https://bigsoundbank.com/licenses.html) | The close hits, the echo off the blocks, the debris settle | 8 |
| BigSoundBank Splash City set (park crowd, children, water flow, sea waves, pump, wave splashes, whistle, water drops, waterfalls, air and air extractor, cash register, frying, bubbles, a child shouting) | Joseph SARDIN | [CC0](https://bigsoundbank.com/licenses.html) | The water park: five looping beds plus the wave machine, flumes, concessions, the Riptide and going under | 18 |
| BigSoundBank Urban Jungle set (crowd, city birds, freight crossing, forest wind, ventilation, car and bus passes, jackhammer, siren pass, crossing bell and warning, steam locomotive) | Joseph SARDIN | [CC0](https://bigsoundbank.com/licenses.html) | The living city: five looping beds plus seven street and railway events | 12 |
| BigSoundBank destruction set (rattle, bending metal, breaking twigs, wall knocks, falling stone, falling steel and iron bars, breaking glass, car and truck engines, a passing motorcycle, leaves, a stick on railings) | Joseph SARDIN | [CC0](https://bigsoundbank.com/licenses.html) | Materials giving way and the street itself: 19 recordings, listed one by one in the licensing register | 19 |
| [15 vocal male strain / hurt / pain / jump](https://opengameart.org/content/15-vocal-male-strainhurtpainjump-sounds) | qubodup | CC0 1.0 | Grunts, effort and short pain yelps | 7 |
| [Female hurt grunts and groans](https://opengameart.org/content/female-hurt-grunts-groans) | Nocturnal_Vanguard | CC0 1.0 | Grunts, pain and a long hurt cry | 5 |
| [Female high-pitched scream SFX](https://opengameart.org/content/female-high-pitched-scream-sfx) | WuxiaScrub | CC0 1.0 | Launch screams | 4 |
| [Female scream 1](https://opengameart.org/content/female-scream-1) | Nocturnal_Vanguard | CC0 1.0 | Launch scream | 1 |
| [Male grunt/yelling sounds](https://opengameart.org/content/male-gruntyelling-sounds) | HaelDB | CC0 1.0 | Male launch screams: six shouts, one per the pack's four vocalists | 6 |
| [Fast Cheerful punk rock lo-fi](https://opengameart.org/content/fast-cheerful-punk-rock-lo-fi) | annandistance | CC0 1.0 | The menu track: 73 s of fast punk rock, streamed on the title and menu screens | 1 |
| BigSoundBank effects: [ratchets](https://bigsoundbank.com/small-ratchet-s0794.html), [rope](https://bigsoundbank.com/rope-1-s3420.html), [whip cracks](https://bigsoundbank.com/whip-crack-1-s2949.html), [doors](https://bigsoundbank.com/creaking-door-2-s3205.html), [whooshes](https://bigsoundbank.com/whoosh-3-s1795.html), [wind](https://bigsoundbank.com/strong-wind-2-s0152.html), [cloth](https://bigsoundbank.com/cloth-s0013.html), [body falls](https://bigsoundbank.com/body-fall-1-s2452.html), [rolling](https://bigsoundbank.com/trash-can-rolling-on-a-road-1-s1287.html), [tyre skid](https://bigsoundbank.com/tire-squeal-s0500.html), [ball bounces](https://bigsoundbank.com/metal-ball-bounce-1-s2242.html) | Joseph SARDIN | [CC0](https://bigsoundbank.com/licenses.html) | The slingshot and the body in the air: latch, creak, tension, release, whoosh, flight wind, landings, rolling, skidding, bouncing; plus 8 voice takes (Wilhelm, a pain cry, breathless man and woman) | 40 |

## Materials

Every surface has its own recordings, and a hit is a stack rather than one file: the
material impact, then what the material does about it.

- **Wood** — a crate or a bench is a wooden impact; at force it also *splinters*,
  and a wooden structure coming apart cracks, throws splinters and drops its pieces.
- **Metal** — barrels, bins, signs and railings are clangs. A light knock *rattles*;
  a heavy one on a dumpster, pipes or the mixer makes the metal *bend and groan*;
  a fallen metal object lands with a *sheet-steel* clatter.
- **Glass** — the pane breaks, then the shards keep arriving: a layer of falling
  fragments that plays a beat after the smash.
- **Concrete and stone** — walls and concrete planters take a hard, dull knock with
  grit; masonry breaking gives a low crump, then chunks hitting the ground (rubble).
- **Vehicles** — plate and chassis, then the engine catches and, on a hard enough
  hit, a window goes with it.
- **The street** — a struck tree sheds leaves and, when it is hit hard, snaps a
  branch; parasols and canopies flap cloth with a faint rattle of their frame.

## Urban Jungle

The street level is not one ambience file. Five recorded beds lie under the traffic
and never sit still: a crowd around the corner, birds on the wires, rail behind the
buildings, air moving between the blocks, a roof unit humming. Each has its own slow
breath, cycling at a different rate, so the city moves instead of hissing.

On a slower clock the block does things: a car, a bus or a scooter goes past on a
random side, a site works for a moment, a siren crosses, the crossing bell rings,
and now and then a train arrives — bell first, then the warning, then the body of it
swelling as it passes and thinning as it leaves.

## Splash City

Five recorded beds sit under the park and drift on their own cycles: the crowd on
the deck, children somewhere off the path, the lazy river's current, the wave pool
breathing, and the plant that runs it all.

The zones speak for themselves. A swell breaking plays a recorded crash, and a big
one is preceded by three lifeguard whistle blasts before the water heaves. A ride
down a flume adds real water rushing to the synth wash, with a splash at the bottom.
The Riptide has a sequence: the duct wakes with suction and a pump thump, a recorded
air loop runs for the whole ride, and the far mouth lets go with a release and a
rush. Going under in a pool brings up a bubble bed and ducks the park.

## Ouch Bucks

Ouch Bucks are banknotes, so the money is paper, not coins. A single note being
snapped flat, a handful of them moving, a stack squared up on the counter and a run
of them being counted — recorded, then gently high-passed so newsprint reads as
crumpled currency rather than a newspaper.

| Recording | Creator | Licence | Use | Files |
| --- | --- | --- | --- | --- |
| [Paper](https://bigsoundbank.com/paper-s0785.html), [newspaper manipulations](https://bigsoundbank.com/news-paper-manipulations-s1251.html), [newspaper pages](https://bigsoundbank.com/newspaper-pages-s1250.html), [paper ball](https://bigsoundbank.com/ball-paper-1-s1220.html), [torn paper](https://bigsoundbank.com/torn-paper-2-s3239.html) | Joseph SARDIN | [CC0](https://bigsoundbank.com/licenses.html) | notes, stacks, counting, rewards | 5 |

## Explosions

Every bang is built, never played straight. The caller passes a size and the mix
picks a different take at a different pitch each time, so no two explosions match.
Under the recording sits a synthesised sub-sweep — the part that lands in the chest
and costs nothing from the download budget.

- **Heavy** (a tower, the fountain) — two heavy takes layered a fraction apart at
different pitches, an echo off the far blocks, a crackle of debris, and rubble
settling on the ground.
- **Medium** (a barrel, a canister) — one blast take, a quieter echo and a debris
tail.
- **Small** (a firework, a prop popping) — a pop, doubled a beat later at a higher
pitch.
- **Secondary and chain reactions** fire the same function again with a smaller
size a moment later, so a chain sounds like separate objects going off rather than
one sample retriggered.

## Menus

The screens have a voice of their own, built in the engine rather than sampled, so
it matches the chimes the game already speaks with and costs nothing from the
download budget:

- **A screen arriving** — an airy swell and a rising third for the title, a short
  whoosh for the level list, a two-note blip for the roster, a note set down on the
  counter for the store, a three-note lift for the dailies, a deeper one for the
  legends.
- **Buttons** — Kenney's interface ticks for select, confirm, back and close.
- **Unlocking a character** — a note snapped flat, then a rising chime.
- **Challenges** — three rising notes when one closes; the all-three sweep adds a
  fourth and a stack being squared up. The pay is counted out underneath.
- **Results** — a record or a launch with wreckage gets the rising sting; a
  wasted launch gets a shrug (a falling minor third and a soft note flutter).

## Feel

**The pull** is one held gesture, not a stream of clicks. Starting a drag wakes a
tension rig: a sawtooth that tightens from 52 to 130 Hz, noise being held under
strain that opens from 680 Hz to 2.4 kHz, and a fibre squeak that only appears
past 84% stretch. Four notches mark the pull being won, so a long drag climbs
instead of droning, and the recorded creaks come faster (165 ms down to 90 ms)
and higher the further the band goes back. Letting go silences the rig in 12 ms;
dropping the pull lets it sigh out in 300 ms.

**The launch** scales with the pull: the band snapping forward, the pouch and body
taking the load, the air being pushed aside, a saw drop and a sub sweep, all
rising together — and the ambience ducks harder and longer the harder the throw
(30% for 320 ms on a weak pull, 40% for 520 ms on a full one). Measured: a full
pull reads 5.9 dB over the street, the launch peaks 3.9 dB above that at −3.1
dBFS, with no clipping.

**Bodies are not props.** A hit on a person used to be a yelp with nothing hitting
it: the flesh surface had no layer. It now gets a soft thud, a rustle of clothes
and, on a real hit, the meaty version a frame later, plus a rubbery bonk under the
voice line for the comedy.

**Arrival.** Each level introduces itself in the two seconds before the player can
pull. Splash City: a crowd leaning in, a splash, a distant whistle, a kid. Urban
Jungle: a car passing, birds, traffic, a bell. It rides the ambience bus, so it
ducks and dims with the rest of the street.

## The mix

Every recording is levelled once, against a target that matches its job, and the
engine only ever applies a bus gain and a per-call trim on top of that.

| Family | Level | Why |
| --- | --- | --- |
| Vocals | loudest | the character is the joke, so it sits in front of the hits |
| Impacts, breaks, sling, body, water | foreground | short takes levelled by their peak, long ones by their loudness, so a light tap stays a light tap |
| Explosions | with the hits | a shade under the impacts they interrupt, never over them |
| Material destruction | with the hits | lifted 3 dB so a splinter still reads over the street |
| Menus, coins, Ouch Bucks | quiet | a tick, a note, a count — never a fanfare |
| Ambience and its beds | background | the street sits about 7 dB under a hit |

Measured on the master with the game's own chain: the street bed sits at **−23.5
dB RMS**, a heavy explosion peaks **8.7 dB above the bed's peak**, a button tick
lands **3 dB above** it, and the whole session produced **zero clipped samples**.

**Safety.** Master volume feeds a compressor, and the compressor feeds a soft
clipper: unity up to −4 dBFS, then a tanh shoulder that flattens to 0.98 and can
never pass 1.0. A stress test that forces three tones at 2.7× full scale into the
master used to leave the graph at 1.08 (clipping); it now peaks at 0.875 with
nothing past full scale.

**Voices.** Twenty-four voices normally, more for heavy sounds and half that for
ambience, so a pile-up of impacts thins out instead of turning to mush. Every
bed is ducked 40–60% for a beat under an explosion and comes back on its own.

## What is recorded, and what is still synthesised

Recordings replace the most-heard, most-scrutinised sounds:

- **Impacts** on props and scenery, by material and weight, with the surface
  answering under a body hit.
- **Breaks** — glass, wood, panels — plus the debris settling afterwards.
- **Explosions**, **car hits**, **splashes**, **things toppling and landing**.
- **UI** taps and menu moves, and **Ouch Bucks** counting when money moves.
- **Ambience**: a city traffic field recording under the street, a real outdoor
  pool under the water park.
- **The slingshot**: a ratchet latch as the body is loaded, a wood-and-rope creak
  as the band is stretched, three tension steps as the pull is won, a whip crack
  as it lets go, the pouch and body taking the load, and the air shoved aside.
- **Flight**: a real wind bed that rises with speed and follows the body across
  the screen, cloth flutter, and separate whooshes for the body and for things
  thrown past the camera.
- **The body on the ground**: heavyweight landings, rolling rumble, a flat skid,
  and a lighter bounce for contacts that are not landings.
- **The flyers themselves**: recorded grunts, efforts, pain yelps, surprise gasps,
  coming up for air, and a launch scream for each character. The takes are tagged
  male or female (`VOICE_TAKES` in `src/samples.js`) and each flyer draws only
  from their own pool, so a man screams like a man and a woman like a woman. The
  synth profiles still decide each flyer's pitch and length; the recording is
  pitched to match, and every character keeps a take of its own.

Deliberately still synthesised, because they are design, not placeholders:

- **Picker stings and the brand cues.** The sixteen `SCREAMS` profiles still
  shape each flyer's voice (pitch, length, vowel, growl), and they remain the
  voice when the library has not decoded yet; the recordings are pitched from
  those same profiles so the characters keep their identity.
- **The lift and park music**, combo tones and milestone chimes. The menu track is a real
  CC0 recording (annandistance, "Fast Cheerful punk rock lo-fi"); the synthesised
  street-punk bar loop it replaced is still the fallback when that file cannot play.
- **The lunges and the launcher's steel clang**, which are tuned per gesture and
  voiced by the same synth the fork uses.

The synth is also the runtime fallback: a sound still plays if a file has not
decoded yet on a cold start, or if a fetch fails. Nothing in the game waits for
the library to load.
