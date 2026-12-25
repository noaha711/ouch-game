# PART 10 — the menu theme, polished

The song is the same song. Every change below is a mix and master change to the
CC0 recording already in the game (`annandistance`, "Fast Cheerful punk rock
lo-fi", OpenGameArt, CC0 1.0 — no new source, no added notes).

## What the old file got wrong

Measured before the work:

| | old `music_menu_punk.mp3` |
|---|---|
| Length | 73.0 s, ending in a 1.4 s fade to −66 dB |
| Loudness | −10.1 LUFS, loudness range 1.0 LU (a wall) |
| Peaks | +0.7 dBTP, 39 samples already clipped |
| Spectrum | 72 % of its energy below 500 Hz; 2–4 kHz at 2.5 %, 4–8 kHz at 2.2 %, 8–16 kHz at 0.76 % |
| Stereo | L/R correlation 0.988 (nearly mono) |

So it was loud, clipped and dark: the guitars and drums blurred together, and
the loop had a hole in it because the file fades to silence before it wraps.

## The chain

`ffmpeg` filters, in order. Every move is small; the character is untouched.

```
highpass=f=33
equalizer=f=55:t=q:w=1:g=-1.2        # take the sub rumble off phone speakers
equalizer=f=180:t=q:w=1.0:g=-2.0     # mud out of the kick and guitars
equalizer=f=320:t=q:w=1.0:g=-2.0     # boxiness
equalizer=f=520:t=q:w=1.2:g=-0.8
equalizer=f=1400:t=q:w=1.2:g=0.8     # body back on the snare
equalizer=f=2600:t=q:w=0.9:g=2.0     # the melody and the vocal bite
equalizer=f=4200:t=q:w=1.0:g=1.2     # pick and hat attack
highshelf=f=6500:g=-1.0              # tame the lo-fi hiss before it is lifted
highshelf=f=11000:g=1.2              # air, kept modest
acompressor=threshold=0.5:ratio=1.5:attack=15:release=220:makeup=1
extrastereo=m=1.12                   # a little width; the mix stays mono-safe
aexciter=amount=1.2:drive=6:blend=0.12:freq=5000:ceil=11000
```

Then the level: −1.8 dB of gain and `alimiter=limit=0.861` (peaks at −1.3 dBFS),
encoded to MP3 at 192 kbps CBR. Result: **−12.7 LUFS integrated, −1.0 dBTP,
no clipped samples.**

New spectrum: 250–500 Hz 14.1 %, 500–1k 14.5 %, 1–2k 12.3 %, 2–4k 6.2 %,
4–8k 4.4 %, 8–16k 3.4 %. The midrange the melody lives in is up about 4.5 dB
against the low mid; the top is up about 2.5 dB, not more.

L/R correlation is now 0.979 — still safe when a phone sums to mono.

## The loop

`<audio loop>` was wrapping from near silence into a hard downbeat. The file is
now a true loop: the last 1.4 s (the ending fade) is folded into the first
1.4 s with an equal-power crossfade, so the tail dissolves into the opening hit
instead of dropping out.

The crossfade is circular, not an append: the output is
`xfade(tail, head) ++ body`, length 71.6 s. At the wrap, the last sample is the
first sample of the final hit and the first sample of the file is the same
place, so there is no step and no gap. Measured seam: 0.089 of full scale,
last 50 ms at −14.2 dB, first 50 ms at −14.9 dB.

## The gain in the game

`MENU_TRACK_GAIN` goes from 0.9 to 1.15 in `src/audio.js`. The new master is
2.6 dB quieter than the crushed one, so this small lift keeps the menu music at
the same level in the mix (measured −24.1 dBFS RMS at the master output at the
default volume, which is where the old file sat). The MUSIC slider and the mute
button are untouched; the level still comes from `musicVolume`.

## Verified, and not verified

Checked: loudness and true peak of the shipped file, spectrum before and after,
no clipped samples, the loop wrap in a real browser (`currentTime` crosses the
end and continues from the start without a pause), the file is served and played
by the game (music contributes ~9 dB of RMS at the master output, and drops by
that much with the MUSIC slider at zero).

Not checked: nobody listened to it. The judgements above are measurements, not
ears.
