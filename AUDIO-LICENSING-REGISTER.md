# Audio licensing register — OUCH! Ragdoll Mayhem

Audit record for every sound in the game: what it is, who made it, where it came
from, what its licence allows, and what was verified. Read on **5 December 2026**
from each source's own page; the licence pages are the authority and terms change.

**Position: the game ships CC0 1.0 audio only.** Every recording in
`public/audio` is a public-domain dedication: commercial use, modification and
redistribution are all permitted, with no attribution required and no
share-alike or non-commercial condition anywhere in the build. Attribution is
given anyway in [AUDIO-CREDITS.md](AUDIO-CREDITS.md) because it costs nothing and
credits the recordists.

Because CC0 permits redistribution outright, serving the MP3s from the public web
build (each file is individually fetchable from `/audio/…`) raises no question.
That would not be true of several "free" licences below, where the raw file may
be used inside a game but not handed out on its own.

---

## 1. Sources evaluated

Read on each site's own licence page; quoted points are the parts that decide
whether a commercial game may ship the audio.

| Source | Licence model | Commercial game use | Attribution | Modification | Redistribution of raw files | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| **[Kenney](https://kenney.nl/assets)** | CC0 1.0, stated per pack and on the [support page](https://kenney.nl/support) | Yes — "You're free to use them, even in commercial projects" | Not required | Allowed | Allowed (CC0); asked not to reuse the Kenney logo itself | **USED** — 75 assets |
| **[OpenGameArt](https://opengameart.org)** | Per item: CC0, CC BY 3.0/4.0, CC BY-SA, OGA-BY, GPL | Depends on the item | Required for every non-CC0 item | Depends (BY-SA forces share-alike) | Depends | **USED** — 61 assets, CC0 items only |
| **[BigSoundBank](https://bigsoundbank.com/licenses.html)** | CC0 1.0 / WTFPL / public-domain dedication | Yes — "use, including for commercial purposes… without any restrictions" | Not required (a credit is invited) | Allowed | Allowed | **USED** — 103 assets (1 ambience, 32 sling / flight / body effects, 8 voice takes, 19 material and destruction recordings, 12 Urban Jungle beds and events, 18 Splash City beds and events, 8 explosions and effects, 5 paper-money recordings) |
| **[Sonniss #GameAudioGDC](https://sonniss.com/gdc-bundle-license)** | Own EULA, v2.0 effective 27 Aug 2026 | Yes — "personal and commercial projects without attribution" | Not required | Allowed | **Prohibited**: may not supply the sounds "as sound effects to any other person… whether unmodified, modified or re-designed", including in sample packs, asset packs or templates | Not used — excellent quality, but not public domain and needs per-bundle licence tracking; kept as the reserve if a sound is missing from CC0 |
| **[Freesound](https://freesound.org/help/faq)** | Per upload: CC0, CC BY 4.0 or CC BY-NC 4.0 (older Sampling+) | Only for CC0 and CC BY items; **CC BY-NC rules out a game that earns money** | Required for CC BY and BY-NC (sound title, author, URL, licence) | Allowed | Allowed for CC0; BY requires the credit to travel | Not used — account-gated downloads, and the licence differs per file, so every single file needs its own record; one careless BY-NC download would contaminate the build |
| **[Pixabay](https://pixabay.com/service/license-summary)** | Content before 9 Jan 2019: CC0. After: [Pixabay Content License](https://pixabay.com/service/terms) (not CC0) | Yes — commercial and non-commercial | Not required | Allowed | **Prohibited**: cannot sell or distribute the file "on a standalone basis" | Not used — the Content License is Pixabay's own and uploader provenance cannot be checked; CC0 packs give the same coverage with a cleaner record |
| **[Mixkit](https://mixkit.co/license/#sfxFree)** | Mixkit Sound Effects Free License (Envato) | Yes — "Video games" is named as a permitted use | Not required | Allowed ("download, copy, modify, distribute") | **Prohibited**: not "on its own, as stock, in a tool or template, or with source files"; no registering with Content ID; site is 18+ | Not used — licence is acceptable, but the catalogue is video-editing oriented and thin on material-specific impacts |
| **[ZapSplat](https://www.zapsplat.com/license/)** | ZapSplat Standard License, Basic (free) vs Premium | Yes — "unlimited number of personal, commercial, and broadcast projects" | **Required for Basic**: credit "ZapSplat" wherever reasonably possible; not required on Premium | Allowed | **Prohibited**: may not "redistribute our sounds in any form", nor use them as the primary value of a product | Not used — would force a credit line for a game that needs none, and free accounts get MP3 only with download limits |
| **[99Sounds](https://99sounds.org/license/)** | Own royalty-free licence | Yes — "personal and commercial projects" | Not required | Allowed | **Prohibited**: may not sell or redistribute the files "on their own or as a separate attachment" | Not used — not CC0, and the licence carves out noise/sleep apps, which is a category this game's park ambience could plausibly be argued into |
| **[SoundBible](https://soundbible.com)** | Per file; often public domain, sometimes attribution, some personal-use only | Only for the public-domain/attribution rows | Sometimes | Sometimes | Unclear | **Rejected** — no site-wide licence, and the personal-use rows are exactly the trap this register exists to avoid |
| **FreeSoundEffects.com** | Mixed; free category is personal use | No, for the free category | — | — | — | **Rejected** — non-commercial terms |

Also considered and not used: **Freesound's API bulk CC0 search** (still needs an
account and a per-file record, and the API returns plenty of BY-NC uploads);
**paid libraries** (Sound Ideas, Boom Library, Pro Sound Effects) — no licence
problem, but the brief was free and freely redistributable audio.

### Why Kenney and the OpenGameArt CC0 packs won

1. **One licence for the whole build.** Nothing to prove per file beyond "this
   file came from that pack", so the register below is a complete record rather
   than a partial one.
2. **Redistribution is settled.** CC0 lets the files sit in a public repository
   and a public build. Sonniss, Pixabay, Mixkit, ZapSplat and 99Sounds all
   restrict handing the raw audio on, which would have meant reasoning about
   every delivery channel.
3. **Attribution cannot go stale.** A credit line that must travel with a CC BY
   asset is easy to lose in a rebuild; CC0 cannot be breached that way.
4. **Fit.** Kenney's impact set is organised by material *and* weight
   (`impactWood_heavy_…`, `impactGlass_light_…`), which is exactly the axis this
   game's collisions need; rubberduck's packs cover the softer junk-material
   breaks, and the two ambience recordings are real field recordings.

---

## Voices

The flyers are voiced from CC0 recordings too, all of them read and downloaded from
pages that state CC0 1.0 on 5 December 2026:

| Pack | Creator | Licence | Used for | Files |
| --- | --- | --- | --- | ---: |
| [15 vocal male strain / hurt / pain / jump](https://opengameart.org/content/15-vocal-male-strainhurtpainjump-sounds) | qubodup | CC0 1.0 | Grunts, effort, short pain yelps | 7 |
| [Female hurt grunts and groans](https://opengameart.org/content/female-hurt-grunts-groans) | Nocturnal_Vanguard | CC0 1.0 | Grunts, pain, a long hurt cry | 5 |
| [Female high-pitched scream SFX](https://opengameart.org/content/female-high-pitched-scream-sfx) | WuxiaScrub | CC0 1.0 | Launch screams | 4 |
| [Female scream 1](https://opengameart.org/content/female-scream-1) | Nocturnal_Vanguard | CC0 1.0 | Launch scream | 1 |
| BigSoundBank: [Wilhelm](https://bigsoundbank.com/wilhelm-scream-s0477.html), [cry of pain](https://bigsoundbank.com/cry-of-pain-s2361.html), [breathless man](https://bigsoundbank.com/breathless-man-s1103.html), [breathless woman](https://bigsoundbank.com/breathless-woman-s1345.html) | Joseph SARDIN | CC0 1.0 | Deep-voice yell, pain, surprise gasps, coming up for air | 8 |

Every take is a single voice, cut out of the pack by level and silence so no two
reactions share a recording. Characters keep their own take and their own pitch:
the synth profiles in `SCREAMS` still decide how high and how long a flyer's voice
is, and the recording is pitched to match.

## Materials and destruction

Nineteen more CC0 recordings, each one a different material or interaction rather
than one generic collision:

| What it does in the game | Recording | Page |
| --- | --- | --- |
| Metal rattling (3 takes) | rapid rattle, slow rattle, rattle | [s0316](https://bigsoundbank.com/rapid-rattle-s0316.html), [s0318](https://bigsoundbank.com/rattle-slow-s0318.html), [s0923](https://bigsoundbank.com/rattle-s0923.html) |
| Metal bending and groaning | creaking metal door, grinding barrier | [s0616](https://bigsoundbank.com/creaking-metallic-door-s0616.html), [s2358](https://bigsoundbank.com/grinding-metal-barrier-closure-1-s2358.html) |
| Wood splintering (2 takes) | broken twigs | [s1299](https://bigsoundbank.com/broken-twigs-1-s1299.html), [s1300](https://bigsoundbank.com/broken-twigs-2-s1300.html) |
| Objects hitting a wall | knocks on a tiled wall | [s0401](https://bigsoundbank.com/knock-knock-on-a-tiled-wall-s0401.html) |
| Concrete / stone rubble | falling stone | [s1022](https://bigsoundbank.com/fall-of-stone-s1022.html) |
| Heavy metal falling (2 takes) | falling sheet steel, falling iron bar | [s1771](https://bigsoundbank.com/falling-sheet-steel-bar-1-s1771.html), [s0234](https://bigsoundbank.com/iron-bar-falling-1-s0234.html) |
| Glass shattering and fragments (2 takes) | broken glass, glasses on a table | [s0771](https://bigsoundbank.com/broken-glass-s0771.html), [s1205](https://bigsoundbank.com/3-glasses-on-table-s1205.html) |
| Engines (2 takes) and a passing vehicle | car engine, truck engine, motorcycle passing | [s0291](https://bigsoundbank.com/car-engine-2-s0291.html), [s1442](https://bigsoundbank.com/truck-engine-1-s1442.html), [s0906](https://bigsoundbank.com/2-motorcycle-passing-s0906.html) |
| Branches and leaves (3 takes) | stick on railings, feet in leaves | [s0995](https://bigsoundbank.com/wooden-stick-on-bars-s0995.html), [s0137](https://bigsoundbank.com/feet-in-leaves-s0137.html), [s2889](https://bigsoundbank.com/feet-in-leaves-2-s2889.html) |

All nine pages state CC0 1.0 and were read on 5 December 2026. No train sound is
used here as an object collision: the game has no train to hit. The railway lives
in the Urban Jungle ambience instead, where it is a place rather than a prop
(see *Urban Jungle* below).

## Urban Jungle

Twelve CC0 recordings build the level's identity. Five are seamless beds, four of
them decoded and folded end-to-start so the loop has no seam, each one EQ'd back
to sit behind the action (the crowd low-passed to a block away, the rail to a
rumble, the site to a distant thud):

| Layer | Recording | Why it is there |
| --- | --- | --- |
| Crowd | [outdoor market](https://bigsoundbank.com/outdoor-market-1-s2728.html) | people around the corner, never quite intelligible |
| Birds | [birds in the city](https://bigsoundbank.com/birds-in-the-city-1-s3575.html) | the wires and the rooftops |
| Rail | [freight train crossing](https://bigsoundbank.com/freight-train-crossing-s3341.html) | the line behind the buildings, always there |
| Wind | [forest wind in the trees](https://bigsoundbank.com/forest-wind-in-the-trees-s0904.html) | air moving between the blocks |
| Plant hum | [ventilation](https://bigsoundbank.com/ventilation-1-s0032.html) | a roof unit two streets over |

Seven are events on a slower clock:

| Event | Recording |
| --- | --- |
| A car going past | [car passing at 50 km/h](https://bigsoundbank.com/car-passing-50km-h-3-s2987.html) |
| A bus going past | [London bus](https://bigsoundbank.com/london-bus-s0644.html) |
| A scooter going past | [motorcycle passing](https://bigsoundbank.com/2-motorcycle-passing-s0906.html) (shared with the vehicle layer) |
| A site working | [electric jackhammer](https://bigsoundbank.com/electric-jackhammer-1-s2634.html) |
| An emergency vehicle | [two-tone siren passing](https://bigsoundbank.com/2-tons-siren-passage-s2030.html) |
| The crossing bell | [bell of a level crossing](https://bigsoundbank.com/bell-of-a-level-crossing-s0899.html) |
| A train arriving, warning, leaving | [level crossing warning](https://bigsoundbank.com/level-crossing-warning-s1064.html) + [steam locomotive passage](https://bigsoundbank.com/steam-locomotive-passage-s3009.html) |

Every page states CC0 1.0 and was read on 5 December 2026. The train is one
event assembled from three plays of the same recording at rising and then falling
level and rate — approaching, crossing, gone — with the bell ahead of it and the
warning between, so it never announces itself the same way twice.

## Splash City

Eighteen CC0 recordings give the water park its own soundscape. Five are beds,
looped and EQ'd to sit behind the action; the rest are events the level can fire
from the zone they belong to.

| Layer / event | Recording | Where it belongs |
| --- | --- | --- |
| Park crowd | [outdoor pool in Spain](https://bigsoundbank.com/outdoor-pool-in-spain-s0824.html) | the deck, everywhere |
| Children | [laughter of children](https://bigsoundbank.com/laughter-of-children-s1660.html) | off the path, never in front of you |
| Lazy river | [water flow](https://bigsoundbank.com/water-flow-1-s0204.html) | the current around the bends |
| Wave pool | [sea waves](https://bigsoundbank.com/sea-waves-s0266.html) | the swell under the wave machine |
| Plant | [electric pump, water](https://bigsoundbank.com/electric-pump-water-s0710.html) | the machinery behind the pools |
| Wave crash | [big splash 1](https://bigsoundbank.com/splash-big-1-s1519.html) / [big splash 2](https://bigsoundbank.com/splash-big-2-s1520.html) | a swell breaking |
| Lifeguard whistle | [plastic whistle](https://bigsoundbank.com/plastic-whistle-s1017.html) | warnings, and the big-wave signal |
| Dripping water | [drops of water 1](https://bigsoundbank.com/drops-of-water-1-s1384.html) / [2](https://bigsoundbank.com/drops-of-water-2-s1385.html) | the deck after a wave |
| Slide water | [mini waterfall](https://bigsoundbank.com/mini-waterfall-s0996.html) / [small waterfall 2](https://bigsoundbank.com/small-waterfall-2-s0219.html) | water rushing down a flume |
| Riptide suction | [air](https://bigsoundbank.com/air-s0138.html) | the duct waking up and pulling a body in |
| Riptide air | [air extractor](https://bigsoundbank.com/air-extractor-s1032.html) | the ride through the duct |
| Cash register | [beep of a cash register](https://bigsoundbank.com/beep-of-a-cash-register-s1417.html) | the concession stands |
| Food on the griddle | [frying bath 1](https://bigsoundbank.com/frying-bath-1-s2505.html) | the concession stands |
| Underwater | [water bubbles](https://bigsoundbank.com/water-bubbles-s0150.html) | head under in a pool |
| Children shouting | [kids scream 1](https://bigsoundbank.com/kids-scream-1-s1148.html) | play, distance, one voice |

Every page states CC0 1.0 and was read on 5 December 2026. The five beds ship at
64 kbps mono so the whole library still fits the phone budget; nothing else
changed bitrate.

## Ouch Bucks and menus

Five CC0 recordings carry the currency, all Joseph SARDIN / BigSoundBank:

| Use | Recording |
| --- | --- |
| One note snapped (unlock, small reward) | [torn paper](https://bigsoundbank.com/torn-paper-2-s3239.html) |
| Notes moving (payout, purchase) | [paper](https://bigsoundbank.com/paper-s0785.html), [newspaper manipulations](https://bigsoundbank.com/news-paper-manipulations-s1251.html) |
| Counting a run of notes | [newspaper pages](https://bigsoundbank.com/newspaper-pages-s1250.html) |
| A stack squared up | [paper ball](https://bigsoundbank.com/ball-paper-1-s1220.html) |

All five are paper handling, read on 5 December 2026, and are filtered (high-pass
around 300 Hz, low-pass around 6 kHz) so newsprint reads as crumpled banknotes.
The menu stings themselves are synthesised in the engine (see the credits) and add
no assets. No paper-money recording was used that was not CC0; no CC-BY money pack
was needed.

## Explosions and special effects

Sixteen CC0 recordings in sizes, so a chain reaction never repeats itself:

| Use | Recording |
| --- | --- |
| Heavy detonations (2 takes) | [cannon shots](https://opengameart.org/content/25-cc0-bang-firework-sfx) (rubberduck) |
| Heavy, close | [bang 06](https://opengameart.org/content/25-cc0-bang-firework-sfx) |
| Medium blasts (3 takes) | [bang 01, 03, 09](https://opengameart.org/content/25-cc0-bang-firework-sfx) |
| Medium, short punch | [explosion 2](https://bigsoundbank.com/explosion-2-s1808.html) |
| Small pops (2 takes) | [shots 1, 2](https://opengameart.org/content/25-cc0-bang-firework-sfx) |
| Small, dry | [explosion 1](https://bigsoundbank.com/explosion-1-s1807.html) |
| Small, silly | [deodorant bomb](https://bigsoundbank.com/deodorant-bomb-s0162.html) |
| Echo off the blocks (2 takes) | [explosion far away](https://bigsoundbank.com/explosion-far-away-s1023.html), [far away 2](https://bigsoundbank.com/explosion-far-away-2-s1806.html) |
| Debris crackle (2 takes) | [fireworks](https://bigsoundbank.com/fireworks-s0831.html), [firework burst](https://opengameart.org/content/25-cc0-bang-firework-sfx) |
| Glass burst | [glass burst](https://bigsoundbank.com/glass-burst-s0148.html) |

All CC0, read on 5 December 2026. Bigger CC0-built explosion packs exist, but the
ones found were CC-BY 3.0 (qubodup's "2 high quality explosions", dklon's boom
packs, varkalandar's low-frequency boom), so they were **not** used: the register
stays CC0-only.

## 2. Packs in use

| Pack | Creator | Licence | Source page | Direct download | Assets |
| --- | --- | --- | --- | --- | ---: |
| Impact Sounds | Kenney | CC0 1.0 | [kenney.nl/assets/impact-sounds](https://kenney.nl/assets/impact-sounds) | [pack mirror (OGG)](https://cc0-sounds.netlify.app/download/kenney_impactsounds) | 51 |
| Interface Sounds | Kenney | CC0 1.0 | [kenney.nl/assets/interface-sounds](https://kenney.nl/assets/interface-sounds) | [pack mirror (OGG)](https://cc0-sounds.netlify.app/download/kenney_interfacesounds) | 15 |
| Casino Audio | Kenney | CC0 1.0 | [kenney.nl/assets/casino-audio](https://kenney.nl/assets/casino-audio) | [pack mirror (OGG)](https://cc0-sounds.netlify.app/download/kenney_casinoaudio) | 9 |
| 100 CC0 SFX | rubberduck | CC0 1.0 | [opengameart.org/content/100-cc0-sfx](https://opengameart.org/content/100-cc0-sfx) | [100-CC0-SFX_0.zip](https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip) | 28 |
| 75 CC0 breaking / falling / hit sfx | rubberduck | CC0 1.0 | [opengameart.org/content/75-cc0-breaking-falling-hit-sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) | [sfx_breaking_and_falling.zip](https://opengameart.org/sites/default/files/sfx_breaking_and_falling.zip) | 15 |
| 40 CC0 water / splash / slime SFX | rubberduck | CC0 1.0 | [opengameart.org/content/40-cc0-water-splash-slime-sfx](https://opengameart.org/content/40-cc0-water-splash-slime-sfx) | [water-splash-slime-sfx.zip](https://opengameart.org/sites/default/files/water-splash-slime-sfx.zip) | 11 |
| High traffic road sounds | IgnasD | CC0 1.0 | [opengameart.org/content/high-traffic-road-sounds](https://opengameart.org/content/high-traffic-road-sounds) | [gatve Varniu_2.ogg](https://opengameart.org/sites/default/files/gatve%20Varniu_2.ogg) | 1 |
| Outdoor pool atmosphere (s0434) | Joseph SARDIN | CC0 1.0 | [bigsoundbank.com/…-s0434.html](https://bigsoundbank.com/outdoor-pool-atmosphere-s0434.html) | [0434.ogg](https://bigsoundbank.com/UPLOAD/ogg/0434.ogg) | 1 |
| 32 individual effects — ratchet, rope, whip crack, door creak, whoosh, wind, cloth, body fall, rolling bin, tyre skid, ball bounce | Joseph SARDIN | CC0 1.0 | one page per recording, listed per file in section 3 | one `.ogg` per recording | 32 |

Every pack and every individual recording above states the licence as **CC0 1.0**
at the URL given, checked on 5 December 2026. Each Kenney file is linked to the
exact `.ogg` it came from on the CC0 mirror; each OpenGameArt file is inside the
zip named in the row; each BigSoundBank effect links to its own recording page and
to the `.ogg` downloaded from it.

### What every shipped asset is permitted to do

| Question | Answer across all 265 assets |
| --- | --- |
| Commercial use, including a paid game | Permitted, with no royalty and no revenue share |
| Attribution required | No |
| Modification (trim, re-encode, pitch, layer) | Permitted; the shipped MP3s are themselves modified copies |
| Include inside a game build | Permitted |
| Redistribute the raw files, even standalone | Permitted, because CC0 waives the rights entirely |
| Content ID / rights-management registration | Not registered by us, and no third party can validly claim these works |
| AI training | Not applicable; none of the assets is used for that |

The pipeline re-encodes every source to MP3 (mono 96 kbps for one-shots, stereo
128 kbps for ambience). That is a permitted derivative under CC0.

---

## 3. Register of assets in use

One row per shipped file. `Direct download` points at the exact source file where
the host exposes one, or at the containing archive next to the file name inside it.
All 77 distinct direct links returned HTTP 200 when checked on 5 December 2026.

The permissions in section 2 apply to every row: commercial use, modification and
redistribution are permitted, and no attribution is required.

<!-- BEGIN GENERATED ASSETS -->
**265 assets — 5.80 MiB of MP3 — every row CC0 1.0.**

| # | Asset | Group | Len (s) | Creator | Licence | Source page | Direct download |
| ---: | --- | --- | ---: | --- | --- | --- | --- |
| 1 | `air/air_flap_01.mp3` | air | 2.25 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank cloth](https://bigsoundbank.com/cloth-s0013.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0013.ogg) |
| 2 | `air/air_flap_02.mp3` | air | 1.23 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank flag in the wind 2](https://bigsoundbank.com/flag-in-the-wind-2-s1633.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1633.ogg) |
| 3 | `air/air_whoosh_01.mp3` | air | 0.60 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank whoosh 3](https://bigsoundbank.com/whoosh-3-s1795.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1795.ogg) |
| 4 | `air/air_whoosh_02.mp3` | air | 0.57 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank whoosh 4](https://bigsoundbank.com/whoosh-4-s1796.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1796.ogg) |
| 5 | `air/air_whoosh_03.mp3` | air | 0.24 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank whoosh 5](https://bigsoundbank.com/whoosh-5-s1797.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1797.ogg) |
| 6 | `air/air_whoosh_04.mp3` | air | 0.50 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank whoosh 7](https://bigsoundbank.com/whoosh-7-s1800.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1800.ogg) |
| 7 | `air/air_whoosh_05.mp3` | air | 0.52 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank whoosh 8](https://bigsoundbank.com/whoosh-8-s1801.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1801.ogg) |
| 8 | `air/air_whoosh_06.mp3` | air | 0.37 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank whoosh 10](https://bigsoundbank.com/whoosh-10-s1798.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1798.ogg) |
| 9 | `air/air_wind_01.mp3` | air | 8.05 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank strong wind 2](https://bigsoundbank.com/strong-wind-2-s0152.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0152.ogg) |
| 10 | `ambience/amb_city_traffic.mp3` | ambience | 59.64 | IgnasD | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [High traffic road sounds](https://opengameart.org/content/high-traffic-road-sounds) | [file](https://opengameart.org/sites/default/files/gatve%20Varniu_2.ogg) |
| 11 | `ambience/amb_pool.mp3` | ambience | 49.71 | Joseph SARDIN (BigSoundBank) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Outdoor pool atmosphere (s0434)](https://bigsoundbank.com/outdoor-pool-atmosphere-s0434.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0434.ogg) |
| 12 | `body/body_bounce_01.mp3` | body | 1.04 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank metal ball bounce 1](https://bigsoundbank.com/metal-ball-bounce-1-s2242.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/2242.ogg) |
| 13 | `body/body_bounce_02.mp3` | body | 1.04 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank glass ball bounce 1](https://bigsoundbank.com/glass-ball-bounce-1-s2240.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/2240.ogg) |
| 14 | `body/body_land_01.mp3` | body | 1.15 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank body fall 1](https://bigsoundbank.com/body-fall-1-s2452.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/2452.ogg) |
| 15 | `body/body_land_02.mp3` | body | 0.97 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank body fall 2](https://bigsoundbank.com/body-fall-2-s2453.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/2453.ogg) |
| 16 | `body/body_land_03.mp3` | body | 1.02 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank jumping on dirt road 2](https://bigsoundbank.com/jumping-on-dirt-road-2-s1838.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1838.ogg) |
| 17 | `body/body_roll_01.mp3` | body | 3.03 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank trash can rolling on a road 1](https://bigsoundbank.com/trash-can-rolling-on-a-road-1-s1287.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1287.ogg) |
| 18 | `body/body_roll_02.mp3` | body | 3.06 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank trash can rolling on a road 2](https://bigsoundbank.com/trash-can-rolling-on-a-road-2-s1288.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1288.ogg) |
| 19 | `body/body_slide_01.mp3` | body | 1.83 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank tire squeal](https://bigsoundbank.com/tire-squeal-s0500.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0500.ogg) |
| 20 | `body/body_slide_02.mp3` | body | 1.65 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank footsteps on gravels 2](https://bigsoundbank.com/footsteps-on-gravels-2-s1117.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1117.ogg) |
| 21 | `breaks/brk_breaking_01.mp3` | breaks | 1.10 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [75 CC0 breaking / falling / hit sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) | [zip](https://opengameart.org/sites/default/files/sfx_breaking_and_falling.zip) · `brk_breaking_01` |
| 22 | `breaks/brk_breaking_02.mp3` | breaks | 0.57 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [75 CC0 breaking / falling / hit sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) | [zip](https://opengameart.org/sites/default/files/sfx_breaking_and_falling.zip) · `brk_breaking_02` |
| 23 | `breaks/brk_falling_01.mp3` | breaks | 1.10 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [75 CC0 breaking / falling / hit sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) | [zip](https://opengameart.org/sites/default/files/sfx_breaking_and_falling.zip) · `brk_falling_01` |
| 24 | `breaks/brk_falling_02.mp3` | breaks | 1.07 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [75 CC0 breaking / falling / hit sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) | [zip](https://opengameart.org/sites/default/files/sfx_breaking_and_falling.zip) · `brk_falling_02` |
| 25 | `breaks/brk_glass_breaking_01.mp3` | breaks | 0.81 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [75 CC0 breaking / falling / hit sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) | [zip](https://opengameart.org/sites/default/files/sfx_breaking_and_falling.zip) · `brk_glass_breaking_01` |
| 26 | `breaks/brk_glass_breaking_02.mp3` | breaks | 0.42 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [75 CC0 breaking / falling / hit sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) | [zip](https://opengameart.org/sites/default/files/sfx_breaking_and_falling.zip) · `brk_glass_breaking_02` |
| 27 | `breaks/brk_glass_breaking_03.mp3` | breaks | 0.81 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [75 CC0 breaking / falling / hit sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) | [zip](https://opengameart.org/sites/default/files/sfx_breaking_and_falling.zip) · `brk_glass_breaking_03` |
| 28 | `breaks/brk_metal_hit_01.mp3` | breaks | 0.29 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [75 CC0 breaking / falling / hit sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) | [zip](https://opengameart.org/sites/default/files/sfx_breaking_and_falling.zip) · `brk_metal_hit_01` |
| 29 | `breaks/brk_metal_hit_02.mp3` | breaks | 0.60 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [75 CC0 breaking / falling / hit sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) | [zip](https://opengameart.org/sites/default/files/sfx_breaking_and_falling.zip) · `brk_metal_hit_02` |
| 30 | `breaks/brk_metal_hit_03.mp3` | breaks | 0.50 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [75 CC0 breaking / falling / hit sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) | [zip](https://opengameart.org/sites/default/files/sfx_breaking_and_falling.zip) · `brk_metal_hit_03` |
| 31 | `breaks/brk_rock_breaking_01.mp3` | breaks | 1.18 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [75 CC0 breaking / falling / hit sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) | [zip](https://opengameart.org/sites/default/files/sfx_breaking_and_falling.zip) · `brk_rock_breaking_01` |
| 32 | `breaks/brk_rock_breaking_02.mp3` | breaks | 0.91 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [75 CC0 breaking / falling / hit sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) | [zip](https://opengameart.org/sites/default/files/sfx_breaking_and_falling.zip) · `brk_rock_breaking_02` |
| 33 | `breaks/brk_wood_breaking_01.mp3` | breaks | 0.34 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [75 CC0 breaking / falling / hit sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) | [zip](https://opengameart.org/sites/default/files/sfx_breaking_and_falling.zip) · `brk_wood_breaking_01` |
| 34 | `breaks/brk_wood_breaking_02.mp3` | breaks | 0.29 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [75 CC0 breaking / falling / hit sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) | [zip](https://opengameart.org/sites/default/files/sfx_breaking_and_falling.zip) · `brk_wood_breaking_02` |
| 35 | `breaks/brk_wood_breaking_03.mp3` | breaks | 0.52 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [75 CC0 breaking / falling / hit sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) | [zip](https://opengameart.org/sites/default/files/sfx_breaking_and_falling.zip) · `brk_wood_breaking_03` |
| 36 | `breaks/crash_bell_01.mp3` | breaks | 1.33 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | [zip](https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip) · `crash_bell_01` |
| 37 | `breaks/crash_bell_02.mp3` | breaks | 0.57 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | [zip](https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip) · `crash_bell_02` |
| 38 | `breaks/crash_door_02.mp3` | breaks | 0.89 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | [zip](https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip) · `crash_door_02` |
| 39 | `breaks/crash_explosion.mp3` | breaks | 0.60 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | [zip](https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip) · `crash_explosion` |
| 40 | `breaks/crash_glass_01.mp3` | breaks | 0.42 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | [zip](https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip) · `crash_glass_01` |
| 41 | `breaks/crash_glass_02.mp3` | breaks | 0.42 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | [zip](https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip) · `crash_glass_02` |
| 42 | `breaks/crash_glass_03.mp3` | breaks | 0.44 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | [zip](https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip) · `crash_glass_03` |
| 43 | `breaks/crash_glass_04.mp3` | breaks | 0.99 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | [zip](https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip) · `crash_glass_04` |
| 44 | `breaks/crash_glass_05.mp3` | breaks | 1.07 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | [zip](https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip) · `crash_glass_05` |
| 45 | `breaks/crash_hit_01.mp3` | breaks | 0.31 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | [zip](https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip) · `crash_hit_01` |
| 46 | `breaks/crash_hit_02.mp3` | breaks | 0.37 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | [zip](https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip) · `crash_hit_02` |
| 47 | `breaks/crash_hit_03.mp3` | breaks | 0.47 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | [zip](https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip) · `crash_hit_03` |
| 48 | `breaks/crash_hit_04.mp3` | breaks | 0.50 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | [zip](https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip) · `crash_hit_04` |
| 49 | `breaks/crash_metal_01.mp3` | breaks | 0.65 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | [zip](https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip) · `crash_metal_01` |
| 50 | `breaks/crash_metal_02.mp3` | breaks | 0.31 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | [zip](https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip) · `crash_metal_02` |
| 51 | `breaks/crash_metal_03.mp3` | breaks | 0.39 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | [zip](https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip) · `crash_metal_03` |
| 52 | `breaks/crash_metal_04.mp3` | breaks | 1.04 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | [zip](https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip) · `crash_metal_04` |
| 53 | `breaks/crash_metal_05.mp3` | breaks | 0.89 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | [zip](https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip) · `crash_metal_05` |
| 54 | `breaks/crash_metal_06.mp3` | breaks | 0.71 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | [zip](https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip) · `crash_metal_06` |
| 55 | `breaks/crash_paper_01.mp3` | breaks | 0.47 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | [zip](https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip) · `crash_paper_01` |
| 56 | `breaks/crash_slam_01.mp3` | breaks | 0.52 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | [zip](https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip) · `crash_slam_01` |
| 57 | `breaks/crash_slam_02.mp3` | breaks | 0.68 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | [zip](https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip) · `crash_slam_02` |
| 58 | `breaks/crash_slam_03.mp3` | breaks | 0.60 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | [zip](https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip) · `crash_slam_03` |
| 59 | `breaks/crash_slam_04.mp3` | breaks | 0.34 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | [zip](https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip) · `crash_slam_04` |
| 60 | `breaks/crash_tools_02.mp3` | breaks | 0.60 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | [zip](https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip) · `crash_tools_02` |
| 61 | `breaks/crash_wooden_01.mp3` | breaks | 0.42 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | [zip](https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip) · `crash_wooden_01` |
| 62 | `breaks/crash_wooden_02.mp3` | breaks | 0.44 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | [zip](https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip) · `crash_wooden_02` |
| 63 | `breaks/crash_wooden_03.mp3` | breaks | 0.47 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | [zip](https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip) · `crash_wooden_03` |
| 64 | `cash/cash_flip_01.mp3` | cash | 2.64 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/newspaper-pages-s1250.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1250.ogg) |
| 65 | `cash/cash_note_01.mp3` | cash | 1.15 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/torn-paper-2-s3239.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/3239.ogg) |
| 66 | `cash/cash_paper_01.mp3` | cash | 1.83 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/news-paper-manipulations-s1251.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1251.ogg) |
| 67 | `cash/cash_paper_02.mp3` | cash | 1.83 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/paper-s0785.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0785.ogg) |
| 68 | `cash/cash_stack_01.mp3` | cash | 1.75 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/ball-paper-1-s1220.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1220.ogg) |
| 69 | `coins/coin_chipLay1.mp3` | coins | 0.21 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Casino Audio](https://kenney.nl/assets/casino-audio) | [file](https://cc0-sounds.netlify.app/sounds/kenney_casinoaudio/Audio/chipLay1.ogg) |
| 70 | `coins/coin_chipLay2.mp3` | coins | 0.26 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Casino Audio](https://kenney.nl/assets/casino-audio) | [file](https://cc0-sounds.netlify.app/sounds/kenney_casinoaudio/Audio/chipLay2.ogg) |
| 71 | `coins/coin_chipsCollide1.mp3` | coins | 0.29 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Casino Audio](https://kenney.nl/assets/casino-audio) | [file](https://cc0-sounds.netlify.app/sounds/kenney_casinoaudio/Audio/chipsCollide1.ogg) |
| 72 | `coins/coin_chipsCollide2.mp3` | coins | 0.26 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Casino Audio](https://kenney.nl/assets/casino-audio) | [file](https://cc0-sounds.netlify.app/sounds/kenney_casinoaudio/Audio/chipsCollide2.ogg) |
| 73 | `coins/coin_chipsHandle1.mp3` | coins | 0.65 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Casino Audio](https://kenney.nl/assets/casino-audio) | [file](https://cc0-sounds.netlify.app/sounds/kenney_casinoaudio/Audio/chipsHandle1.ogg) |
| 74 | `coins/coin_chipsHandle2.mp3` | coins | 0.57 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Casino Audio](https://kenney.nl/assets/casino-audio) | [file](https://cc0-sounds.netlify.app/sounds/kenney_casinoaudio/Audio/chipsHandle2.ogg) |
| 75 | `coins/coin_chipsHandle3.mp3` | coins | 0.26 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Casino Audio](https://kenney.nl/assets/casino-audio) | [file](https://cc0-sounds.netlify.app/sounds/kenney_casinoaudio/Audio/chipsHandle3.ogg) |
| 76 | `coins/coin_chipsStack1.mp3` | coins | 0.31 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Casino Audio](https://kenney.nl/assets/casino-audio) | [file](https://cc0-sounds.netlify.app/sounds/kenney_casinoaudio/Audio/chipsStack1.ogg) |
| 77 | `coins/coin_chipsStack2.mp3` | coins | 0.21 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Casino Audio](https://kenney.nl/assets/casino-audio) | [file](https://cc0-sounds.netlify.app/sounds/kenney_casinoaudio/Audio/chipsStack2.ogg) |
| 78 | `dst/dst_bend_01.mp3` | dst | 1.23 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/creaking-metallic-door-s0616.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0616.ogg) |
| 79 | `dst/dst_bend_02.mp3` | dst | 1.04 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/grinding-metal-barrier-closure-1-s2358.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/2358.ogg) |
| 80 | `dst/dst_glass_01.mp3` | dst | 1.04 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/broken-glass-s0771.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0771.ogg) |
| 81 | `dst/dst_glass_02.mp3` | dst | 1.23 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/3-glasses-on-table-s1205.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1205.ogg) |
| 82 | `dst/dst_metal_fall_01.mp3` | dst | 1.04 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/falling-sheet-steel-bar-1-s1771.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1771.ogg) |
| 83 | `dst/dst_metal_fall_02.mp3` | dst | 0.94 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/iron-bar-falling-1-s0234.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0234.ogg) |
| 84 | `dst/dst_rattle_01.mp3` | dst | 0.73 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/rapid-rattle-s0316.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0316.ogg) |
| 85 | `dst/dst_rattle_02.mp3` | dst | 0.94 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/rattle-slow-s0318.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0318.ogg) |
| 86 | `dst/dst_rattle_03.mp3` | dst | 0.94 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/rattle-s0923.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0923.ogg) |
| 87 | `dst/dst_rubble_01.mp3` | dst | 1.44 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/fall-of-stone-s1022.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1022.ogg) |
| 88 | `dst/dst_splinter_01.mp3` | dst | 0.50 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/broken-twigs-1-s1299.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1299.ogg) |
| 89 | `dst/dst_splinter_02.mp3` | dst | 0.44 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/broken-twigs-2-s1300.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1300.ogg) |
| 90 | `dst/dst_wall_01.mp3` | dst | 0.76 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/knock-knock-on-a-tiled-wall-s0401.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0401.ogg) |
| 91 | `fx/fx_blast_01.mp3` | fx | 1.04 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [25 CC0 bang / firework SFX](https://opengameart.org/content/25-cc0-bang-firework-sfx) | [file](https://opengameart.org/sites/default/files/25-CC0-bang-sfx.zip) |
| 92 | `fx/fx_blast_02.mp3` | fx | 1.10 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [25 CC0 bang / firework SFX](https://opengameart.org/content/25-cc0-bang-firework-sfx) | [file](https://opengameart.org/sites/default/files/25-CC0-bang-sfx.zip) |
| 93 | `fx/fx_blast_03.mp3` | fx | 1.10 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [25 CC0 bang / firework SFX](https://opengameart.org/content/25-cc0-bang-firework-sfx) | [file](https://opengameart.org/sites/default/files/25-CC0-bang-sfx.zip) |
| 94 | `fx/fx_blast_04.mp3` | fx | 0.37 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/explosion-2-s1808.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1808.ogg) |
| 95 | `fx/fx_crackle_01.mp3` | fx | 2.25 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/fireworks-s0831.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0831.ogg) |
| 96 | `fx/fx_crackle_02.mp3` | fx | 1.15 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [25 CC0 bang / firework SFX](https://opengameart.org/content/25-cc0-bang-firework-sfx) | [file](https://opengameart.org/sites/default/files/25-CC0-bang-sfx.zip) |
| 97 | `fx/fx_far_01.mp3` | fx | 2.85 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/explosion-far-away-s1023.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1023.ogg) |
| 98 | `fx/fx_far_02.mp3` | fx | 0.73 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/explosion-far-away-2-s1806.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1806.ogg) |
| 99 | `fx/fx_glass_01.mp3` | fx | 1.93 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/glass-burst-s0148.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0148.ogg) |
| 100 | `fx/fx_heavy_01.mp3` | fx | 1.83 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [25 CC0 bang / firework SFX](https://opengameart.org/content/25-cc0-bang-firework-sfx) | [file](https://opengameart.org/sites/default/files/25-CC0-bang-sfx.zip) |
| 101 | `fx/fx_heavy_02.mp3` | fx | 1.28 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [25 CC0 bang / firework SFX](https://opengameart.org/content/25-cc0-bang-firework-sfx) | [file](https://opengameart.org/sites/default/files/25-CC0-bang-sfx.zip) |
| 102 | `fx/fx_heavy_03.mp3` | fx | 1.33 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [25 CC0 bang / firework SFX](https://opengameart.org/content/25-cc0-bang-firework-sfx) | [file](https://opengameart.org/sites/default/files/25-CC0-bang-sfx.zip) |
| 103 | `fx/fx_pop_01.mp3` | fx | 0.50 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [25 CC0 bang / firework SFX](https://opengameart.org/content/25-cc0-bang-firework-sfx) | [file](https://opengameart.org/sites/default/files/25-CC0-bang-sfx.zip) |
| 104 | `fx/fx_pop_02.mp3` | fx | 0.42 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [25 CC0 bang / firework SFX](https://opengameart.org/content/25-cc0-bang-firework-sfx) | [file](https://opengameart.org/sites/default/files/25-CC0-bang-sfx.zip) |
| 105 | `fx/fx_pop_03.mp3` | fx | 0.26 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/explosion-1-s1807.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1807.ogg) |
| 106 | `fx/fx_pop_04.mp3` | fx | 0.94 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/deodorant-bomb-s0162.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0162.ogg) |
| 107 | `impacts/footstep_concrete_000.mp3` | impacts | 0.13 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/footstep_concrete_000.ogg) |
| 108 | `impacts/footstep_concrete_001.mp3` | impacts | 0.16 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/footstep_concrete_001.ogg) |
| 109 | `impacts/footstep_concrete_002.mp3` | impacts | 0.16 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/footstep_concrete_002.ogg) |
| 110 | `impacts/footstep_grass_000.mp3` | impacts | 0.81 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/footstep_grass_000.ogg) |
| 111 | `impacts/footstep_grass_001.mp3` | impacts | 0.71 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/footstep_grass_001.ogg) |
| 112 | `impacts/footstep_wood_000.mp3` | impacts | 0.31 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/footstep_wood_000.ogg) |
| 113 | `impacts/footstep_wood_001.mp3` | impacts | 0.29 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/footstep_wood_001.ogg) |
| 114 | `impacts/impactBell_heavy_000.mp3` | impacts | 1.52 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactBell_heavy_000.ogg) |
| 115 | `impacts/impactBell_heavy_001.mp3` | impacts | 1.78 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactBell_heavy_001.ogg) |
| 116 | `impacts/impactGeneric_light_000.mp3` | impacts | 0.21 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactGeneric_light_000.ogg) |
| 117 | `impacts/impactGeneric_light_001.mp3` | impacts | 0.16 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactGeneric_light_001.ogg) |
| 118 | `impacts/impactGeneric_light_002.mp3` | impacts | 0.21 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactGeneric_light_002.ogg) |
| 119 | `impacts/impactGlass_heavy_000.mp3` | impacts | 0.29 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactGlass_heavy_000.ogg) |
| 120 | `impacts/impactGlass_heavy_001.mp3` | impacts | 0.47 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactGlass_heavy_001.ogg) |
| 121 | `impacts/impactGlass_heavy_002.mp3` | impacts | 0.29 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactGlass_heavy_002.ogg) |
| 122 | `impacts/impactGlass_light_000.mp3` | impacts | 0.26 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactGlass_light_000.ogg) |
| 123 | `impacts/impactGlass_light_001.mp3` | impacts | 0.24 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactGlass_light_001.ogg) |
| 124 | `impacts/impactGlass_medium_000.mp3` | impacts | 0.57 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactGlass_medium_000.ogg) |
| 125 | `impacts/impactGlass_medium_001.mp3` | impacts | 0.57 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactGlass_medium_001.ogg) |
| 126 | `impacts/impactMetal_heavy_000.mp3` | impacts | 0.21 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactMetal_heavy_000.ogg) |
| 127 | `impacts/impactMetal_heavy_001.mp3` | impacts | 0.39 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactMetal_heavy_001.ogg) |
| 128 | `impacts/impactMetal_heavy_002.mp3` | impacts | 0.16 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactMetal_heavy_002.ogg) |
| 129 | `impacts/impactMetal_light_000.mp3` | impacts | 0.42 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactMetal_light_000.ogg) |
| 130 | `impacts/impactMetal_light_001.mp3` | impacts | 0.29 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactMetal_light_001.ogg) |
| 131 | `impacts/impactMetal_medium_000.mp3` | impacts | 0.31 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactMetal_medium_000.ogg) |
| 132 | `impacts/impactMetal_medium_001.mp3` | impacts | 0.18 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactMetal_medium_001.ogg) |
| 133 | `impacts/impactPlank_medium_000.mp3` | impacts | 0.81 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactPlank_medium_000.ogg) |
| 134 | `impacts/impactPlank_medium_001.mp3` | impacts | 0.81 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactPlank_medium_001.ogg) |
| 135 | `impacts/impactPlate_heavy_000.mp3` | impacts | 0.52 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactPlate_heavy_000.ogg) |
| 136 | `impacts/impactPlate_medium_000.mp3` | impacts | 0.65 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactPlate_medium_000.ogg) |
| 137 | `impacts/impactPlate_medium_001.mp3` | impacts | 0.65 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactPlate_medium_001.ogg) |
| 138 | `impacts/impactPunch_heavy_000.mp3` | impacts | 0.68 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactPunch_heavy_000.ogg) |
| 139 | `impacts/impactPunch_heavy_001.mp3` | impacts | 0.57 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactPunch_heavy_001.ogg) |
| 140 | `impacts/impactPunch_heavy_002.mp3` | impacts | 0.50 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactPunch_heavy_002.ogg) |
| 141 | `impacts/impactPunch_medium_000.mp3` | impacts | 0.47 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactPunch_medium_000.ogg) |
| 142 | `impacts/impactPunch_medium_001.mp3` | impacts | 0.44 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactPunch_medium_001.ogg) |
| 143 | `impacts/impactSoft_heavy_000.mp3` | impacts | 0.57 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactSoft_heavy_000.ogg) |
| 144 | `impacts/impactSoft_heavy_001.mp3` | impacts | 0.60 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactSoft_heavy_001.ogg) |
| 145 | `impacts/impactSoft_heavy_002.mp3` | impacts | 0.60 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactSoft_heavy_002.ogg) |
| 146 | `impacts/impactSoft_medium_000.mp3` | impacts | 0.16 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactSoft_medium_000.ogg) |
| 147 | `impacts/impactSoft_medium_001.mp3` | impacts | 0.21 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactSoft_medium_001.ogg) |
| 148 | `impacts/impactTin_medium_000.mp3` | impacts | 0.18 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactTin_medium_000.ogg) |
| 149 | `impacts/impactTin_medium_001.mp3` | impacts | 0.21 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactTin_medium_001.ogg) |
| 150 | `impacts/impactWood_heavy_000.mp3` | impacts | 0.34 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactWood_heavy_000.ogg) |
| 151 | `impacts/impactWood_heavy_001.mp3` | impacts | 0.34 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactWood_heavy_001.ogg) |
| 152 | `impacts/impactWood_heavy_002.mp3` | impacts | 0.34 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactWood_heavy_002.ogg) |
| 153 | `impacts/impactWood_light_000.mp3` | impacts | 0.31 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactWood_light_000.ogg) |
| 154 | `impacts/impactWood_light_001.mp3` | impacts | 0.31 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactWood_light_001.ogg) |
| 155 | `impacts/impactWood_medium_000.mp3` | impacts | 0.37 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactWood_medium_000.ogg) |
| 156 | `impacts/impactWood_medium_001.mp3` | impacts | 0.37 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactWood_medium_001.ogg) |
| 157 | `impacts/impactWood_medium_002.mp3` | impacts | 0.37 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_impactsounds/Audio/impactWood_medium_002.ogg) |
| 158 | `music/music_menu_punk.mp3` | music | 71.60 | annandistance | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Fast Cheerful punk rock lo-fi](https://opengameart.org/content/fast-cheerful-punk-rock-lo-fi) | [file](https://opengameart.org/sites/default/files/fastsong_0.ogg) |
| — | *menu theme, edited 9 Dec 2026* | — | — | *The same CC0 recording, mastered for the menu: low-mid trim, presence and air lift, light harmonic exciter, nearly-mono stereo kept, peaks limited to -1 dB, 192 kbps. The original ends in a one-second fade, so the end was folded into the start (1.4 s equal-power crossfade) to make a seamless loop. No new notes, no other source. Edited file only ships.* | | | |
| 159 | `nat/nat_branch_01.mp3` | nat | 1.04 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/wooden-stick-on-bars-s0995.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0995.ogg) |
| 160 | `nat/nat_leaves_01.mp3` | nat | 1.23 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/feet-in-leaves-s0137.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0137.ogg) |
| 161 | `nat/nat_leaves_02.mp3` | nat | 1.23 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/feet-in-leaves-2-s2889.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/2889.ogg) |
| 162 | `sling/sl_creak_01.mp3` | sling | 0.76 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank creaking door 2](https://bigsoundbank.com/creaking-door-2-s3205.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/3205.ogg) |
| 163 | `sling/sl_creak_02.mp3` | sling | 0.76 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank creaking door 4](https://bigsoundbank.com/creaking-door-4-s3207.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/3207.ogg) |
| 164 | `sling/sl_creak_03.mp3` | sling | 0.60 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank squeaking parquet 2](https://bigsoundbank.com/squeaking-parquet-2-s3052.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/3052.ogg) |
| 165 | `sling/sl_latch_01.mp3` | sling | 0.39 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank small ratchet](https://bigsoundbank.com/small-ratchet-s0794.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0794.ogg) |
| 166 | `sling/sl_latch_02.mp3` | sling | 0.47 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank large ratchet](https://bigsoundbank.com/large-ratchet-s0795.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0795.ogg) |
| 167 | `sling/sl_latch_03.mp3` | sling | 0.42 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank ratchet tensioner](https://bigsoundbank.com/ratchet-tensioner-s1824.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1824.ogg) |
| 168 | `sling/sl_release_01.mp3` | sling | 0.24 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank whip crack 1](https://bigsoundbank.com/whip-crack-1-s2949.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/2949.ogg) |
| 169 | `sling/sl_release_02.mp3` | sling | 0.31 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank whip crack 2](https://bigsoundbank.com/whip-crack-2-s2950.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/2950.ogg) |
| 170 | `sling/sl_release_03.mp3` | sling | 0.42 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank whip crack 3](https://bigsoundbank.com/whip-crack-3-s2951.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/2951.ogg) |
| 171 | `sling/sl_tension_01.mp3` | sling | 0.94 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank rope 1](https://bigsoundbank.com/rope-1-s3420.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/3420.ogg) |
| 172 | `sling/sl_tension_02.mp3` | sling | 1.33 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank big rope](https://bigsoundbank.com/big-rope-s3426.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/3426.ogg) |
| 173 | `sling/sl_tension_03.mp3` | sling | 1.04 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank heavy chain](https://bigsoundbank.com/heavy-chain-s0359.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0359.ogg) |
| 174 | `sling/sl_thump_01.mp3` | sling | 0.73 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank body fall 4](https://bigsoundbank.com/body-fall-4-s2455.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/2455.ogg) |
| 175 | `sling/sl_thump_02.mp3` | sling | 1.23 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank body fall 5](https://bigsoundbank.com/body-fall-5-s2456.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/2456.ogg) |
| 176 | `ui/ui_back_001.mp3` | ui | 0.10 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Interface Sounds](https://kenney.nl/assets/interface-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_interfacesounds/Audio/back_001.ogg) |
| 177 | `ui/ui_click_001.mp3` | ui | 0.13 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Interface Sounds](https://kenney.nl/assets/interface-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_interfacesounds/Audio/click_001.ogg) |
| 178 | `ui/ui_click_002.mp3` | ui | 0.05 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Interface Sounds](https://kenney.nl/assets/interface-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_interfacesounds/Audio/click_002.ogg) |
| 179 | `ui/ui_click_003.mp3` | ui | 0.05 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Interface Sounds](https://kenney.nl/assets/interface-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_interfacesounds/Audio/click_003.ogg) |
| 180 | `ui/ui_close_001.mp3` | ui | 0.18 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Interface Sounds](https://kenney.nl/assets/interface-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_interfacesounds/Audio/close_001.ogg) |
| 181 | `ui/ui_confirmation_001.mp3` | ui | 0.34 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Interface Sounds](https://kenney.nl/assets/interface-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_interfacesounds/Audio/confirmation_001.ogg) |
| 182 | `ui/ui_confirmation_002.mp3` | ui | 0.57 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Interface Sounds](https://kenney.nl/assets/interface-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_interfacesounds/Audio/confirmation_002.ogg) |
| 183 | `ui/ui_error_001.mp3` | ui | 0.21 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Interface Sounds](https://kenney.nl/assets/interface-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_interfacesounds/Audio/error_001.ogg) |
| 184 | `ui/ui_error_002.mp3` | ui | 0.21 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Interface Sounds](https://kenney.nl/assets/interface-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_interfacesounds/Audio/error_002.ogg) |
| 185 | `ui/ui_open_001.mp3` | ui | 0.18 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Interface Sounds](https://kenney.nl/assets/interface-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_interfacesounds/Audio/open_001.ogg) |
| 186 | `ui/ui_select_001.mp3` | ui | 0.08 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Interface Sounds](https://kenney.nl/assets/interface-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_interfacesounds/Audio/select_001.ogg) |
| 187 | `ui/ui_select_002.mp3` | ui | 0.08 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Interface Sounds](https://kenney.nl/assets/interface-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_interfacesounds/Audio/select_002.ogg) |
| 188 | `ui/ui_select_003.mp3` | ui | 0.42 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Interface Sounds](https://kenney.nl/assets/interface-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_interfacesounds/Audio/select_003.ogg) |
| 189 | `ui/ui_switch_001.mp3` | ui | 0.65 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Interface Sounds](https://kenney.nl/assets/interface-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_interfacesounds/Audio/switch_001.ogg) |
| 190 | `ui/ui_tick_001.mp3` | ui | 0.08 | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Interface Sounds](https://kenney.nl/assets/interface-sounds) | [file](https://cc0-sounds.netlify.app/sounds/kenney_interfacesounds/Audio/tick_001.ogg) |
| 191 | `uj/uj_bell_01.mp3` | uj | 2.51 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/bell-of-a-level-crossing-s0899.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0899.ogg) |
| 192 | `uj/uj_birds_01.mp3` | uj | 18.05 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/birds-in-the-city-1-s3575.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/3575.ogg) |
| 193 | `uj/uj_bus_01.mp3` | uj | 6.03 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/london-bus-s0644.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0644.ogg) |
| 194 | `uj/uj_car_01.mp3` | uj | 5.54 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/car-passing-50km-h-3-s2987.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/2987.ogg) |
| 195 | `uj/uj_crowd_01.mp3` | uj | 20.04 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/outdoor-market-1-s2728.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/2728.ogg) |
| 196 | `uj/uj_hum_01.mp3` | uj | 8.05 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/ventilation-1-s0032.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0032.ogg) |
| 197 | `uj/uj_jack_01.mp3` | uj | 2.22 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/electric-jackhammer-1-s2634.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/2634.ogg) |
| 198 | `uj/uj_rail_01.mp3` | uj | 18.05 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/freight-train-crossing-s3341.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/3341.ogg) |
| 199 | `uj/uj_siren_01.mp3` | uj | 7.03 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/2-tons-siren-passage-s2030.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/2030.ogg) |
| 200 | `uj/uj_train_01.mp3` | uj | 9.04 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/steam-locomotive-passage-s3009.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/3009.ogg) |
| 201 | `uj/uj_warn_01.mp3` | uj | 3.53 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/level-crossing-warning-s1064.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1064.ogg) |
| 202 | `uj/uj_wind_01.mp3` | uj | 20.04 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/forest-wind-in-the-trees-s0904.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0904.ogg) |
| 203 | `veh/veh_engine_01.mp3` | veh | 1.65 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/car-engine-2-s0291.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0291.ogg) |
| 204 | `veh/veh_engine_02.mp3` | veh | 1.65 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/truck-engine-1-s1442.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1442.ogg) |
| 205 | `veh/veh_pass_01.mp3` | veh | 3.53 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/2-motorcycle-passing-s0906.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0906.ogg) |
| 206 | `voice/voice_grunt_01.mp3` | voice | 0.18 | qubodup | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [15 vocal male strain / hurt / pain / jump](https://opengameart.org/content/15-vocal-male-strainhurtpainjump-sounds) | [file](https://opengameart.org/sites/default/files/sls.mp3) |
| 207 | `voice/voice_grunt_02.mp3` | voice | 0.29 | qubodup | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [15 vocal male strain / hurt / pain / jump](https://opengameart.org/content/15-vocal-male-strainhurtpainjump-sounds) | [file](https://opengameart.org/sites/default/files/sls.mp3) |
| 208 | `voice/voice_grunt_03.mp3` | voice | 0.24 | qubodup | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [15 vocal male strain / hurt / pain / jump](https://opengameart.org/content/15-vocal-male-strainhurtpainjump-sounds) | [file](https://opengameart.org/sites/default/files/sls.mp3) |
| 209 | `voice/voice_grunt_04.mp3` | voice | 0.21 | qubodup | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [15 vocal male strain / hurt / pain / jump](https://opengameart.org/content/15-vocal-male-strainhurtpainjump-sounds) | [file](https://opengameart.org/sites/default/files/sls.mp3) |
| 210 | `voice/voice_grunt_05.mp3` | voice | 0.39 | Nocturnal_Vanguard | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Female hurt grunts and groans](https://opengameart.org/content/female-hurt-grunts-groans) | [file](https://opengameart.org/sites/default/files/female_hurt_grunts_groans_1.ogg) |
| 211 | `voice/voice_grunt_06.mp3` | voice | 0.50 | Nocturnal_Vanguard | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Female hurt grunts and groans](https://opengameart.org/content/female-hurt-grunts-groans) | [file](https://opengameart.org/sites/default/files/female_hurt_grunts_groans_1.ogg) |
| 212 | `voice/voice_pain_01.mp3` | voice | 0.39 | qubodup | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [15 vocal male strain / hurt / pain / jump](https://opengameart.org/content/15-vocal-male-strainhurtpainjump-sounds) | [file](https://opengameart.org/sites/default/files/sls.mp3) |
| 213 | `voice/voice_pain_02.mp3` | voice | 0.34 | qubodup | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [15 vocal male strain / hurt / pain / jump](https://opengameart.org/content/15-vocal-male-strainhurtpainjump-sounds) | [file](https://opengameart.org/sites/default/files/sls.mp3) |
| 214 | `voice/voice_pain_03.mp3` | voice | 0.55 | qubodup | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [15 vocal male strain / hurt / pain / jump](https://opengameart.org/content/15-vocal-male-strainhurtpainjump-sounds) | [file](https://opengameart.org/sites/default/files/sls.mp3) |
| 215 | `voice/voice_pain_04.mp3` | voice | 0.71 | Nocturnal_Vanguard | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Female hurt grunts and groans](https://opengameart.org/content/female-hurt-grunts-groans) | [file](https://opengameart.org/sites/default/files/female_hurt_grunts_groans_1.ogg) |
| 216 | `voice/voice_pain_05.mp3` | voice | 0.84 | Nocturnal_Vanguard | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Female hurt grunts and groans](https://opengameart.org/content/female-hurt-grunts-groans) | [file](https://opengameart.org/sites/default/files/female_hurt_grunts_groans_1.ogg) |
| 217 | `voice/voice_pain_06.mp3` | voice | 0.42 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank cry-of-pain](https://bigsoundbank.com/cry-of-pain-s2361.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/2361.ogg) |
| 218 | `voice/voice_scream_01.mp3` | voice | 1.02 | WuxiaScrub | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Female high-pitched scream SFX](https://opengameart.org/content/female-high-pitched-scream-sfx) | [file](https://opengameart.org/sites/default/files/screams.ogg) |
| 219 | `voice/voice_scream_02.mp3` | voice | 0.89 | WuxiaScrub | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Female high-pitched scream SFX](https://opengameart.org/content/female-high-pitched-scream-sfx) | [file](https://opengameart.org/sites/default/files/screams.ogg) |
| 220 | `voice/voice_scream_03.mp3` | voice | 0.91 | WuxiaScrub | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Female high-pitched scream SFX](https://opengameart.org/content/female-high-pitched-scream-sfx) | [file](https://opengameart.org/sites/default/files/screams.ogg) |
| 221 | `voice/voice_scream_04.mp3` | voice | 0.55 | WuxiaScrub | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Female high-pitched scream SFX](https://opengameart.org/content/female-high-pitched-scream-sfx) | [file](https://opengameart.org/sites/default/files/screams.ogg) |
| 222 | `voice/voice_scream_05.mp3` | voice | 0.71 | Nocturnal_Vanguard | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Female scream 1](https://opengameart.org/content/female-scream-1) | [file](https://opengameart.org/sites/default/files/female_scream_1.ogg) |
| 223 | `voice/voice_scream_06.mp3` | voice | 0.60 | Nocturnal_Vanguard | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Female hurt grunts and groans](https://opengameart.org/content/female-hurt-grunts-groans) | [file](https://opengameart.org/sites/default/files/female_hurt_grunts_groans_1.ogg) |
| 224 | `voice/voice_surprise_01.mp3` | voice | 0.63 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank breathless-man](https://bigsoundbank.com/breathless-man-s1103.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1103.ogg) |
| 225 | `voice/voice_surprise_02.mp3` | voice | 0.68 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank breathless-man](https://bigsoundbank.com/breathless-man-s1103.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1103.ogg) |
| 226 | `voice/voice_surprise_03.mp3` | voice | 0.84 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank breathless-woman](https://bigsoundbank.com/breathless-woman-s1345.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1345.ogg) |
| 227 | `voice/voice_surprise_04.mp3` | voice | 0.76 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank breathless-woman](https://bigsoundbank.com/breathless-woman-s1345.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1345.ogg) |
| 228 | `voice/voice_swim_01.mp3` | voice | 0.65 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank breathless-man](https://bigsoundbank.com/breathless-man-s1103.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1103.ogg) |
| 229 | `voice/voice_swim_02.mp3` | voice | 1.57 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank breathless-woman](https://bigsoundbank.com/breathless-woman-s1345.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1345.ogg) |
| 230 | `voice/voice_yell_01.mp3` | voice | 0.97 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank wilhelm-scream](https://bigsoundbank.com/wilhelm-scream-s0477.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0477.ogg) |
| 231 | `voice/voice_yell_02.mp3` | voice | 1.44 | HaelDB | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Male grunt/yelling sounds](https://opengameart.org/content/male-gruntyelling-sounds) | [zip](https://opengameart.org/sites/default/files/yelling%20sounds.zip) · `yell2` |
| 232 | `voice/voice_yell_03.mp3` | voice | 1.49 | HaelDB | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Male grunt/yelling sounds](https://opengameart.org/content/male-gruntyelling-sounds) | [zip](https://opengameart.org/sites/default/files/yelling%20sounds.zip) · `yell10` |
| 233 | `voice/voice_yell_04.mp3` | voice | 0.76 | HaelDB | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Male grunt/yelling sounds](https://opengameart.org/content/male-gruntyelling-sounds) | [zip](https://opengameart.org/sites/default/files/yelling%20sounds.zip) · `1yell4` |
| 234 | `voice/voice_yell_05.mp3` | voice | 0.99 | HaelDB | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Male grunt/yelling sounds](https://opengameart.org/content/male-gruntyelling-sounds) | [zip](https://opengameart.org/sites/default/files/yelling%20sounds.zip) · `2yell11` |
| 235 | `voice/voice_yell_06.mp3` | voice | 1.49 | HaelDB | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Male grunt/yelling sounds](https://opengameart.org/content/male-gruntyelling-sounds) | [zip](https://opengameart.org/sites/default/files/yelling%20sounds.zip) · `3yell1` |
| 236 | `voice/voice_yell_07.mp3` | voice | 1.05 | HaelDB | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Male grunt/yelling sounds](https://opengameart.org/content/male-gruntyelling-sounds) | [zip](https://opengameart.org/sites/default/files/yelling%20sounds.zip) · `3yell14` |
| 237 | `water/water_bubble_01.mp3` | water | 0.73 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [40 CC0 water / splash / slime SFX](https://opengameart.org/content/40-cc0-water-splash-slime-sfx) | [zip](https://opengameart.org/sites/default/files/water-splash-slime-sfx.zip) · `water_bubble_01` |
| 238 | `water/water_loop_water_01.mp3` | water | 3.42 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [40 CC0 water / splash / slime SFX](https://opengameart.org/content/40-cc0-water-splash-slime-sfx) | [zip](https://opengameart.org/sites/default/files/water-splash-slime-sfx.zip) · `water_loop_water_01` |
| 239 | `water/water_loop_water_02.mp3` | water | 7.05 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [40 CC0 water / splash / slime SFX](https://opengameart.org/content/40-cc0-water-splash-slime-sfx) | [zip](https://opengameart.org/sites/default/files/water-splash-slime-sfx.zip) · `water_loop_water_02` |
| 240 | `water/water_splash_01.mp3` | water | 1.41 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [40 CC0 water / splash / slime SFX](https://opengameart.org/content/40-cc0-water-splash-slime-sfx) | [zip](https://opengameart.org/sites/default/files/water-splash-slime-sfx.zip) · `water_splash_01` |
| 241 | `water/water_splash_02.mp3` | water | 0.76 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [40 CC0 water / splash / slime SFX](https://opengameart.org/content/40-cc0-water-splash-slime-sfx) | [zip](https://opengameart.org/sites/default/files/water-splash-slime-sfx.zip) · `water_splash_02` |
| 242 | `water/water_splash_03.mp3` | water | 0.81 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [40 CC0 water / splash / slime SFX](https://opengameart.org/content/40-cc0-water-splash-slime-sfx) | [zip](https://opengameart.org/sites/default/files/water-splash-slime-sfx.zip) · `water_splash_03` |
| 243 | `water/water_splash_04.mp3` | water | 1.04 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [40 CC0 water / splash / slime SFX](https://opengameart.org/content/40-cc0-water-splash-slime-sfx) | [zip](https://opengameart.org/sites/default/files/water-splash-slime-sfx.zip) · `water_splash_04` |
| 244 | `water/water_splash_05.mp3` | water | 1.23 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [40 CC0 water / splash / slime SFX](https://opengameart.org/content/40-cc0-water-splash-slime-sfx) | [zip](https://opengameart.org/sites/default/files/water-splash-slime-sfx.zip) · `water_splash_05` |
| 245 | `water/water_splash_10.mp3` | water | 0.37 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [40 CC0 water / splash / slime SFX](https://opengameart.org/content/40-cc0-water-splash-slime-sfx) | [zip](https://opengameart.org/sites/default/files/water-splash-slime-sfx.zip) · `water_splash_10` |
| 246 | `water/water_splash_11.mp3` | water | 1.18 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [40 CC0 water / splash / slime SFX](https://opengameart.org/content/40-cc0-water-splash-slime-sfx) | [zip](https://opengameart.org/sites/default/files/water-splash-slime-sfx.zip) · `water_splash_11` |
| 247 | `water/water_splash_12.mp3` | water | 0.84 | rubberduck | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [40 CC0 water / splash / slime SFX](https://opengameart.org/content/40-cc0-water-splash-slime-sfx) | [zip](https://opengameart.org/sites/default/files/water-splash-slime-sfx.zip) · `water_splash_12` |
| 248 | `wp/wp_air_01.mp3` | wp | 12.04 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/air-extractor-s1032.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1032.ogg) |
| 249 | `wp/wp_bubbles_01.mp3` | wp | 3.03 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/water-bubbles-s0150.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0150.ogg) |
| 250 | `wp/wp_crash_01.mp3` | wp | 3.24 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/splash-big-1-s1519.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1519.ogg) |
| 251 | `wp/wp_crash_02.mp3` | wp | 4.05 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/splash-big-2-s1520.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1520.ogg) |
| 252 | `wp/wp_crowd_01.mp3` | wp | 20.00 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/outdoor-pool-in-spain-s0824.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0824.ogg) |
| 253 | `wp/wp_drip_01.mp3` | wp | 5.04 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/drops-of-water-1-s1384.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1384.ogg) |
| 254 | `wp/wp_drip_02.mp3` | wp | 5.04 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/drops-of-water-2-s1385.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1385.ogg) |
| 255 | `wp/wp_fry_01.mp3` | wp | 6.03 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/frying-bath-1-s2505.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/2505.ogg) |
| 256 | `wp/wp_kid_01.mp3` | wp | 2.53 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/kids-scream-1-s1148.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1148.ogg) |
| 257 | `wp/wp_kids_01.mp3` | wp | 4.65 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/laughter-of-children-s1660.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1660.ogg) |
| 258 | `wp/wp_pump_01.mp3` | wp | 12.04 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/electric-pump-water-s0710.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0710.ogg) |
| 259 | `wp/wp_register_01.mp3` | wp | 0.24 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/beep-of-a-cash-register-s1417.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1417.ogg) |
| 260 | `wp/wp_river_01.mp3` | wp | 20.04 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/water-flow-1-s0204.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0204.ogg) |
| 261 | `wp/wp_rush_01.mp3` | wp | 4.05 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/mini-waterfall-s0996.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0996.ogg) |
| 262 | `wp/wp_rush_02.mp3` | wp | 4.05 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/small-waterfall-2-s0219.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0219.ogg) |
| 263 | `wp/wp_suck_01.mp3` | wp | 2.53 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/air-s0138.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0138.ogg) |
| 264 | `wp/wp_waves_01.mp3` | wp | 14.00 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/sea-waves-s0266.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/0266.ogg) |
| 265 | `wp/wp_whistle_01.mp3` | wp | 1.44 | Joseph SARDIN | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [BigSoundBank](https://bigsoundbank.com/plastic-whistle-s1017.html) | [file](https://bigsoundbank.com/UPLOAD/ogg/1017.ogg) |

Library digest (SHA-256 over the shipped MP3s in path order): `1ee1bd893cff84b9f2cf7d28ed467fed78908adb0f54058258127b0f4b1066ba`

_Generated by `tools/audio-register.mjs` on 2026-12-05. Do not edit this table by hand._
<!-- END GENERATED ASSETS -->

---

## 4. How to re-verify

```bash
node tools/audio-register.mjs            # rebuild the table above from the library
node tools/audio-register.mjs --verify   # also HEAD-check every direct link
node test/samples.mjs                    # every library entry has a real, playable MP3
```

Re-check the licence pages in section 1 whenever a pack is added or a source is
revisited, and update the date in the header. The library digest in section 3
identifies exactly which files were audited; if the digest changes, the table
must be regenerated and the new files attributed before they ship.

## 5. Change log

| Date | Change |
| --- | --- |
| 2026-12-05 | Register created; 131 CC0 assets across 8 packs audited; 11 sources compared (3 used, 6 held in reserve, 2 rejected on licence grounds) |
| 2026-12-05 | Phase 2: 32 BigSoundBank CC0 recordings added for the slingshot, flight and body (163 assets; 14 recordings compared, all CC0, all pages checked) |
| 2026-12-05 | Phase 10: mixing — beds rebuilt mono 48 kbps and matched at -26 dB RMS (library 6.0 MiB -> 4.6 MiB), one-shot fades on every sample, bed levels trimmed under the effects, bus gains centralised, soft-clip safety stage after the limiter |
| 2026-12-05 | Phase 8: UI and menus — 5 CC0 paper-money recordings (258 assets): notes, stacks, counting and rewards, plus synthesised screen stings, unlock, challenge and results cues. Beds trimmed (park crowd, wave pool) to keep the library under 6 MiB |
| 2026-12-05 | Phase 7: explosions — 16 CC0 recordings (253 assets): heavy cannon detonations, medium blasts, small pops, distant echoes, debris crackle and a glass burst, layered by size with a synth sub. Beds and effects trimmed to keep the library under 6 MiB |
| 2026-12-05 | Phase 6: Splash City — 18 CC0 recordings (237 assets): five park beds (crowd, children, river, waves, plant) plus wave crashes, lifeguard whistle, drips, slide water, Riptide suction and air, cash register, griddle, underwater bubbles, children shouting. Beds re-encoded to 64 kbps mono to stay under the 6 MiB budget |
| 2026-12-05 | Phase 5: Urban Jungle ambience — 12 CC0 recordings (219 assets): five seamless beds (crowd, birds, rail, wind, plant hum) layered under the traffic, seven street events (car, bus, scooter, site, siren, crossing bell, train approach/warning/leave) |
| 2026-12-05 | Phase 4: 19 CC0 material / destruction / engine recordings added (207 assets): metal rattle and bending, wood splintering, wall knocks, stone rubble, falling metal, glass shards, car and truck engines, a passing motorcycle, branches and leaves. Train and rail sounds evaluated and deliberately not shipped — the game has no train |
| 2026-12-05 | Menu music: the title screen now plays a real CC0 punk track (annandistance, "Fast Cheerful punk rock lo-fi", 73 s, streamed through the music bus) instead of only the synthesised bar loop, which stays as the fallback (265 assets). No new licence category: CC0, same as everything else |
| 2026-12-05 | Voice gender split: 6 CC0 male shouts added from HaelDB's "Male grunt/yelling sounds" (264 assets), so the launch scream and the in-flight grunts draw from a male pool or a female pool to match the flyer instead of every flyer sharing the female screams |
| 2026-12-09 | Theme park sound pass: no new recordings added. The park's ambience bed, the ride voices (wheel, coaster, teacups, swing, carousel, game booths), the stone-break voice and the haunted manor voices are all synthesised in `src/audio.js` from oscillators and noise buffers, so there is no new licence to track and nothing copyrighted to clear |
| 2026-12-05 | Phase 3: 25 CC0 vocal takes added — 17 files from four OpenGameArt voice packs (qubodup, Nocturnal_Vanguard, WuxiaScrub) and 8 from four BigSoundBank recordings (188 assets). All CC0; no CC-BY vocal pack was needed |
