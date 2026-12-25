#!/usr/bin/env python3
"""Build the OUCH! sound library.

The game ships real recordings under public/audio, all CC0. This script is the
pipeline that produced them: it takes the downloaded source packs (kept out of
the repo, in a scratch folder), encodes every selected file to MP3 (mono for
one-shots, stereo for ambience), measures each one, and writes:

  public/audio/<group>/<name>.mp3   the assets the game plays
  src/audio-library.js              file, group, duration, mean level, gain

The gain is what the runtime multiplies each sample by, so a tap and a crash
arrive at the mix at the same perceived level instead of whatever the source
pack happened to be recorded at.

Usage:
  python3 tools/build-audio-library.py --raw /path/to/downloaded/packs
Requires ffmpeg (a static build is fine): pass --ffmpeg or put it on PATH.
"""
import argparse
import json
import os
import re
import subprocess
import sys

TARGET_DB = -22.0        # mean level every one-shot aims for
GROUPS = ('voice', 'sling', 'air', 'body', 'impacts', 'breaks', 'dst', 'veh', 'nat', 'fx', 'uj', 'wp', 'water', 'ui', 'coins', 'cash', 'music', 'ambience')


def group_of(filename):
    """Which folder a source file belongs in, from how it is named."""
    base = os.path.splitext(filename)[0]
    if base.startswith('voice_'):
        return 'voice'
    if base.startswith('sl_'):
        return 'sling'
    if base.startswith('air_'):
        return 'air'
    if base.startswith('body_'):
        return 'body'
    if base.startswith(('impact', 'footstep')):
        return 'impacts'
    if base.startswith(('crash_', 'brk_')):
        return 'breaks'
    if base.startswith('dst_'):
        return 'dst'
    if base.startswith('veh_'):
        return 'veh'
    if base.startswith('nat_'):
        return 'nat'
    if base.startswith('uj_'):
        return 'uj'
    if base.startswith('wp_'):
        return 'wp'
    if base.startswith('fx_'):
        return 'fx'
    if base.startswith('water_'):
        return 'water'
    if base.startswith('cash_'):
        return 'cash'
    if base.startswith('ui_'):
        return 'ui'
    if base.startswith('coin_'):
        return 'coins'
    if base.startswith('amb_'):
        return 'ambience'
    if base.startswith('music_'):
        return 'music'
    return None


def run(cmd):
    return subprocess.run(cmd, capture_output=True, text=True)


def probe_duration(ffmpeg, path):
    out = run([ffmpeg, '-hide_banner', '-i', path]).stderr
    m = re.search(r'Duration: (\d+):(\d+):(\d+\.\d+)', out)
    if not m:
        return 0.0
    h, mnt, s = m.groups()
    return int(h) * 3600 + int(mnt) * 60 + float(s)


def levels(ffmpeg, path):
    """Mean and peak level, in dBFS."""
    out = run([ffmpeg, '-hide_banner', '-i', path, '-af', 'volumedetect', '-f', 'null', '-']).stderr
    mean = re.search(r'mean_volume: (-?\d+\.?\d*) dB', out)
    peak = re.search(r'max_volume: (-?\d+\.?\d*) dB', out)
    return (float(mean.group(1)) if mean else None, float(peak.group(1)) if peak else None)


def main():
    here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    ap = argparse.ArgumentParser()
    ap.add_argument('--raw', required=True, help='folder of downloaded source files')
    ap.add_argument('--ffmpeg', default='ffmpeg')
    ap.add_argument('--out', default=os.path.join(here, 'public', 'audio'))
    ap.add_argument('--manifest', default=os.path.join(here, 'src', 'audio-library.js'))
    args = ap.parse_args()

    rows = []
    for name in sorted(os.listdir(args.raw)):
        group = group_of(name)
        if not group:
            print('skip', name, file=sys.stderr)
            continue
        src = os.path.join(args.raw, name)
        if not os.path.isfile(src):
            continue
        dst_dir = os.path.join(args.out, group)
        os.makedirs(dst_dir, exist_ok=True)
        base = os.path.splitext(name)[0]
        dst = os.path.join(dst_dir, base + '.mp3')
        amb = group == 'ambience'
        # music is a full track like ambience: stereo, at 128 kbps, and it is
        # streamed by the game rather than decoded, so its gain is set at play
        wide = amb or group == 'music'
        r = run([args.ffmpeg, '-y', '-hide_banner', '-loglevel', 'error', '-i', src,
                 '-ac', '2' if wide else '1', '-ar', '44100',
                 '-c:a', 'libmp3lame', '-b:a', '128k' if wide else '96k', dst])
        if r.returncode != 0:
            print('FAIL', name, r.stderr[:200], file=sys.stderr)
            continue
        dur = probe_duration(args.ffmpeg, dst)
        db, peak_db = levels(args.ffmpeg, dst)
        # One-shots are level-matched on their mean, which works for impacts and
        # footsteps. Sling parts, air and body sounds are mostly transient or
        # mostly quiet (a whip crack has a -40 dB mean and a -1 dB peak), so they
        # are matched on peak instead or they would arrive far too quiet. Loops
        # are matched on mean, because a loop has no single peak to aim at.
        loop = group in ('air', 'body') and ('_wind_' in base or '_roll_' in base)
        gain = 1.0
        if group == 'music':
            pass  # the mix sets music level, not the per-take gain
        elif not amb:
            if group in ('voice', 'sling', 'air', 'body') and not loop and peak_db is not None:
                gain = 10 ** ((-7.0 - peak_db) / 20)
            elif loop and db is not None:
                gain = 10 ** ((-26.0 - db) / 20)
            elif db is not None:
                gain = 10 ** ((TARGET_DB - db) / 20)
            gain = max(0.4, min(2.5, gain))
        rows.append({
            'name': base,
            'group': group,
            'file': f'/audio/{group}/{base}.mp3',
            'duration': round(dur, 3),
            'bytes': os.path.getsize(dst),
            'meanDb': db,
            'peakDb': peak_db,
            'gain': round(gain, 3),
        })

    rows.sort(key=lambda r: (r['group'], r['name']))
    # a JS module rather than JSON: the game and the node tests both import it
    # without a JSON-import attribute, and the file is greppable
    with open(args.manifest, 'w') as f:
        f.write('// Generated by tools/build-audio-library.py. Do not edit by hand.\n')
        f.write('// Sources and licences: AUDIO-CREDITS.md\n')
        f.write('export const AUDIO_LIBRARY = ')
        json.dump(rows, f, separators=(',', ':'))
        f.write(';\n')

    total = sum(r['bytes'] for r in rows)
    print(f'{len(rows)} files, {total / 1024:.0f} KiB')
    for g in GROUPS:
        items = [r for r in rows if r['group'] == g]
        if not items:
            continue
        print(f'  {g:9s} {len(items):2d} files {sum(i["bytes"] for i in items) / 1024:6.0f} KiB  '
              f'dur {min(i["duration"] for i in items):.2f}-{max(i["duration"] for i in items):.2f}s')


if __name__ == '__main__':
    main()
