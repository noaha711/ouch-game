# Audio source investigation

Checked 5 December 2026 against each source's own licence page. Not legal advice — the licence page on the day of download governs.

**Where the library stands:** 258 assets, 4.6 MiB, every one CC0. Roughly 108 from BigSoundBank (Joseph SARDIN), 83 from Kenney, 4 from OpenGameArt, plus generated synth stings that cost no bytes.

## The constraint that decides most verdicts

The game serves every file as a loose public URL — `/audio/sling/thump.mp3` and so on. Several licences below treat that differently from a sound packed inside a build:

- **CC0** — no problem. Ship it loose, ship the originals, ship anything.
- **Pixabay / Mixkit / Sonniss** — commercial game use is allowed, but the files may not be "distributed on a standalone basis" or "supplied as sound effects". A file anyone can fetch with one URL sits close to that line.
- **Airborne Sound** — explicitly requires clips to be "embedded in the code, and can't be separated from it". Our architecture fails that test outright.

So the licence question and the packaging question are the same question. Staying CC0 keeps them simple.

## Verdicts

| Source | Licence | Commercial game | Credit | Loose files | Verdict |
|---|---|---|---|---|---|
| **Kenney** | CC0 | Yes | No | Fine | Core. UI, plastic, impacts — the right sound for the game's look |
| **BigSoundBank** | CC0 | Yes | No | Fine | Core. Best field/foley coverage, and explicitly **not** in Content ID |
| **OpenGameArt** | Per asset: CC0 / CC-BY / CC-BY-SA / GPL | Yes, per licence | Except CC0 | Fine for CC0 | **CC0 only.** Share-alike and GPL audio would force us to publish our edits under the same licence |
| **Freesound** | Per sound: CC0 / CC-BY / CC-BY-NC / legacy Sampling+ | Per sound | Per sound | Fine for CC0 | **CC0 only, and always process the file** — see Content ID note |
| **Pixabay** | Pixabay Content License (own licence, not CC0 since Jan 2019) | Yes | No | **No standalone distribution** | Avoid while files are loose. Huge catalogue (130k+ SFX), but the terms and our delivery method argue |
| **Mixkit** | Sound Effects Free License | Yes — video games named explicitly | No | **No standalone, no tool or template** | Only if audio is bundled. Note: their **music** licence excludes video games entirely |
| **Sonniss GDC bundle** | Custom EULA v2.0 (Aug 2026) | Yes, unlimited projects | No | **No redistribution as sound effects**; AI training banned | **Biggest quality jump available**, but licensed, not public domain — a policy decision |
| **Boom Library free packs** | Commercial licence on free packs | Yes | No | No resale/sharing | Same category as Sonniss: hero-grade impacts and explosions |
| **Pro Sound Effects free library** | Royalty-free, 1,500+ clips | Yes | No | No redistribution | Worth a look for ambience beds and vehicles |
| **Airborne Sound / A Sound Effect** | Sync/incorporation required, paid | Yes | No | **Must be inseparable from the build** | **Skip.** Incompatible with loose MP3 delivery |

## Per-source notes

**Kenney** — CC0 with nothing to check, which is why 83 of our assets come from it. The catch is only aesthetic: everything sounds like Kenney, so it carries UI and prototypes well and hero moments poorly.

**BigSoundBank** — genuinely CC0, and the licence page states the sounds are not registered with Content ID or any recognition system. For a free web game whose players post clips, that is worth more than a bigger catalogue: no false claims on their videos. Our largest source already.

**OpenGameArt** — the submission page is the licence, not the site. Filter to CC0 and verify each page anyway. Avoid anything CC-BY-SA or GPL: the edited derivative would have to be released under the same terms.

**Freesound** — three licences mixed on one results page, plus retired Sampling+ uploads on old sounds. Filter to CC0 *before* searching, not after. There is a second hazard: musicians register songs built from raw Freesound uploads with Content ID, so an unedited file can trigger claims on players' videos. Any Freesound asset should be edited — pitched, EQ'd, layered, trimmed — which we do anyway.

**Pixabay** — free, no credit, commercial, 130,000+ effects; the blocking phrase is "you cannot sell or distribute the Content on a standalone basis". Also worth remembering that only pre-2019 uploads are actually CC0; anything newer is under Pixabay's own licence.

**Mixkit** — the only one of these whose sound-effect licence names video games outright ("you're permitted to … distribute and publicly perform the Sound Effect Items … in video games"). Small catalogue, video-editor flavoured, and the music licence is a different, stricter document that excludes games — a trap if a track ever gets grabbed from the same site.

**Sonniss GDC bundle** — the professional collections, given away yearly: 7.47 GB / 347+ files in the 2026 bundle, 200 GB+ across earlier years, royalty-free, no attribution, unlimited projects. EULA v2.0 removed the old right to "freely distribute" the files, so they can go inside a game but not be handed on as sound effects. This is where a genuinely better explosion, body impact or city ambience would come from — it is a different class of recording from what CC0 libraries hold.

**Boom Library / Pro Sound Effects** — both give away commercial-licensed free packs (Boom's *Processed Impacts* is 348 sounds of explosions, impacts, risers, swooshes; PSE's free library is 1,500+ ambiences, vehicles and foley). Same terms shape as Sonniss: usable in the game, not redistributable.

## What the library is still short of

Ranked by how much a player would notice:

1. **Top-end explosion variety.** We have sized booms, but they are built from a handful of sources; the biggest blast repeats faster than the small ones.
2. **A real crowd.** Splash City's walla is stitched from individual voices. A recorded crowd bed would make the park sound inhabited rather than populated.
3. **Metal-on-metal and rubber squeal** for the slides and the pier — the two places the park currently sounds like the street.
4. **Distant city layers** — sirens, PA announcements, a bus pulling away — for the gaps between street events.
5. **Cartoon stings** (boing, slide whistle). Synth covers these today; recorded ones would land the comedy harder.

## Recommendation

Keep CC0 as the shipping baseline. It is the only licence class that lets the game serve loose files, publish its own licensing register with direct links, and stay honest about every byte.

If the top three gaps above are worth closing properly, the route is Sonniss — and that is a policy change, not a download: the register would gain a "licensed, not public domain" class, the originals stay out of the repository, only edited derivatives ship, and we would want to stop advertising each file as a standalone MP3 (hashed filenames, or audio packed into a single binary). Worth doing only if the explosions and ambience are going to be rebuilt around professional recordings.

Otherwise: BigSoundBank for anything real-world, Kenney for anything plastic or UI, OpenGameArt and Freesound filtered to CC0 when a specific sound is missing.

## Checklist for any new sound

1. Read the licence on the sound's page, not the site's front page.
2. CC0, or an explicit "may be embedded in a game" grant.
3. Check for Content ID registration (BigSoundBank states none; Freesound does not).
4. Convert to mono, ≤48 kbps, fade in and out, peak-normalise, record mean and peak.
5. Add a register row: direct link, licence, date checked, what was changed.
6. Ship the derivative only; keep the master out of the deployed folder.
