"""Build the 14 remaining Phase 3 flyers on the Quaternius-v2 pipeline.

Usage: python3 tools/build_hero_v2_roster.py [--only id,id] [--no-atlas-cache]
Noah and Riot Rex are untouched; they stay on tools/build_hero_v2.py.
"""
import argparse
import json
import os
import shutil
import sys

sys.path.insert(0, os.path.dirname(__file__))
from hero_mesh import Mesh, export_glb
from hero_v2_base import (
    load_quaternius, add_retargeted, component_labels, region_scale_deform,
    head_only_deform, eye_deform,
)
from hero_v2_atlas import uv_eye, uv_brow, uv
from hero_v2_roster_atlas import build_roster_atlas, build_roster_glow
from hero_v2_roster_defs import ROSTER, ROSTER_IDS
from hero_v2_roster_outfits import (
    build_nine_to_five, build_crash_nurse, build_vacation_disaster, build_castaway,
    build_jungle_jinx, build_dusty_drifter, build_emerald_ace, build_viper_vale,
    build_jack_crash, build_midnight_mercy, build_captain_catastrophe,
)
from hero_v2_roster_custom_parts import build_throttle, build_bonehead, build_chrome_reaper
from hero_phase6_everyday import PHASE6_BUILDERS
from hero_phase7_distinct import PHASE7_BUILDERS
from hero_phase8_distinct import PHASE8_BUILDERS
from hero_phase3_rig import helpers_for, apply_rig_helpers
from hero_phase5 import apply_ps2_profile, add_ps2_gear

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS = os.path.join(ROOT, 'public', 'models')
LEGACY = os.path.join(MODELS, 'legacy')
META = os.path.join(ROOT, 'docs', 'hero-roster')
PREVIEW = os.path.join(ROOT, 'tmp', 'phase3')

HUMAN = {
    'nine-to-five': build_nine_to_five,
    'crash-nurse': build_crash_nurse,
    'vacation-disaster': build_vacation_disaster,
    'castaway': build_castaway,
    'jungle-jinx': build_jungle_jinx,
    'dusty-drifter': build_dusty_drifter,
    'emerald-ace': build_emerald_ace,
    'viper-vale': build_viper_vale,
    'jack-crash': build_jack_crash,
    'midnight-mercy': build_midnight_mercy,
    'captain-catastrophe': build_captain_catastrophe,
}
CUSTOM = {
    'throttle': build_throttle,
    'bonehead': build_bonehead,
    'chrome-reaper': build_chrome_reaper,
}


def build(char, save_preview=True):
    defn = ROSTER[char]
    cfg = defn['deform']
    m = Mesh()
    phase6 = char in PHASE6_BUILDERS
    phase7 = char in PHASE7_BUILDERS
    phase8 = char in PHASE8_BUILDERS
    if char == 'viper-vale':
        from hero_phase_p2_viper import build_viper_vale_p2
        build_viper_vale_p2(m, cfg)
        source = 'OUCH Phase 02 Viper Vale rebuild: custom Phase 02 geometry and painted atlas on the OUCH 11-body rig plus 14 helper bones'
    elif char in ('jungle-jinx', 'midnight-mercy', 'crash-nurse'):
        from hero_phase_p3_extra import PHASE3_BUILDERS, PHASE3_SOURCES
        PHASE3_BUILDERS[char](m, cfg)
        source = PHASE3_SOURCES[char]
    elif char == 'marisol-vega':
        from hero_phase_p4_marisol import build_marisol_vega_p4
        build_marisol_vega_p4(m, cfg)
        source = ('OUCH Phase 04 Marisol Vega: original custom geometry on the OUCH 11-body rig plus helper bones '
                  '(shades, lock, wave1, wave2, wrists, fingers, feet). Glossy cherry halter crop top with gold zip and '
                  'cream racing stripes, high-rise racing shorts with a checker hip panel, bare inclined feet in red '
                  'open-toe strappy heels with gold ankle clasps and slim heels, waist-length espresso waves')
    elif char == 'simone-sparks':
        from hero_phase_p6_simone import build_simone_sparks_p6
        build_simone_sparks_p6(m, cfg)
        source = ('OUCH Phase 06 Simone Sparks: original custom geometry on the OUCH 11-body rig plus helper bones '
                  '(pomR, pomL, pony, ponyTip, wrists, fingers, feet). Turquoise cropped performance shell with an ivory '
                  'and tangerine V wrapping front and back, bare midriff, turquoise pleated skort over dark teal '
                  'compression shorts, colour-block wrist cuffs, white high-top court sneakers with turquoise and orange '
                  'accents, high springy ponytail of defined curls with an orange metallic cuff, orange right pom and '
                  'teal left pom with modelled handles')
    elif char == 'vesper-hex':
        from hero_phase_p5_vesper import build_vesper_hex_p5
        build_vesper_hex_p5(m, cfg)
        source = ('OUCH Phase 05 Vesper Hex: original custom geometry on the OUCH 11-body rig plus helper bones '
                  '(card, drape, fringe, bob, wrists, fingers, feet). Satin violet sweetheart corset crop top with '
                  'silver piping, black high-waisted shorts, asymmetric purple hip drape, opaque painted sheer-look '
                  'tights, tall glossy lace-up black platform boots with high block heels, chin-length lavender bob '
                  'with black underside and asymmetric fringe, black choker with a narrow silver diamond, one violet stage card')
    elif phase8:
        keep = PHASE8_BUILDERS[char](m, cfg)
        if char in ('emerald-ace', 'midnight-mercy'):
            q = load_quaternius()
            labels, _ = component_labels(q['parts']['body'])
            add_retargeted(m, q['parts']['body'], q, uv_scale=0.75,
                           deform=region_scale_deform(cfg), keep=keep, labels=labels)
            add_retargeted(m, q['parts']['eyes'], q, uv_map=uv_eye, deform=eye_deform(cfg))
            add_retargeted(m, q['parts']['brows'], q, uv_map=uv_brow, deform=head_only_deform(cfg))
            source = 'Quaternius Universal Base Characters (CC0 1.0) retargeted to OUCH 11-body rig, custom Phase 8 garments, hands and props'
        else:
            source = 'Custom Phase 8 geometry on the OUCH 11-body rig'
    elif phase7:
        q = load_quaternius()
        labels, _ = component_labels(q['parts']['body'])
        keep = PHASE7_BUILDERS[char](m, cfg)
        add_retargeted(m, q['parts']['body'], q, uv_scale=0.75,
                       deform=region_scale_deform(cfg), keep=keep, labels=labels)
        add_retargeted(m, q['parts']['eyes'], q, uv_map=uv_eye, deform=eye_deform(cfg))
        add_retargeted(m, q['parts']['brows'], q, uv_map=uv_brow, deform=head_only_deform(cfg))
        source = 'Quaternius Universal Base Characters (CC0 1.0) retargeted to OUCH 11-body rig, custom Phase 7 garments, hands and props'
    elif phase6:
        q = load_quaternius()
        labels, _ = component_labels(q['parts']['body'])
        keep = PHASE6_BUILDERS[char](m, cfg)
        add_retargeted(m, q['parts']['body'], q, uv_scale=0.75,
                       deform=region_scale_deform(cfg), keep=keep, labels=labels)
        add_retargeted(m, q['parts']['eyes'], q, uv_map=uv_eye, deform=eye_deform(cfg))
        add_retargeted(m, q['parts']['brows'], q, uv_map=uv_brow, deform=head_only_deform(cfg))
        source = 'Quaternius Universal Base Characters (CC0 1.0) retargeted to OUCH 11-body rig, custom Phase 6 garments, hands and props'
    elif char in HUMAN:
        q = load_quaternius()
        labels, _ = component_labels(q['parts']['body'])
        keep = HUMAN[char](m, cfg)
        add_retargeted(m, q['parts']['body'], q, uv_scale=0.75,
                       deform=region_scale_deform(cfg), keep=keep, labels=labels)
        add_retargeted(m, q['parts']['eyes'], q, uv_map=uv_eye, deform=eye_deform(cfg))
        add_retargeted(m, q['parts']['brows'], q, uv_map=uv_brow, deform=head_only_deform(cfg))
        source = 'Quaternius Universal Base Characters (CC0 1.0) retargeted to OUCH 11-body rig, custom Phase 3 garments and props'
    else:
        CUSTOM[char](m, cfg)
        source = 'Custom Phase 3 geometry on the OUCH 11-body rig'

    # Phase 05 shared silhouette and armour clearance pass, then rig helpers.
    if char in ('emerald-ace', 'chrome-reaper'):
        add_ps2_gear(m, char, cfg, uvfn=uv)
    apply_ps2_profile(m, char)
    helpers = None
    if phase6 or phase7 or phase8 or char in ('marisol-vega', 'vesper-hex', 'simone-sparks'):
        helpers = apply_rig_helpers(m, char)
    os.makedirs(PREVIEW, exist_ok=True)
    preview = os.path.join(PREVIEW, f'atlas-{char}.png') if save_preview else None
    base_bytes, normal_bytes = build_roster_atlas(char, preview)

    # Keep the old procedural GLB once as a rollback copy.
    out = os.path.join(MODELS, f'{char}-hero.glb')
    old = os.path.join(LEGACY, f'{char}-procedural.glb')
    if os.path.exists(out) and not os.path.exists(old):
        os.makedirs(LEGACY, exist_ok=True)
        shutil.copy2(out, old)
    old_meta = os.path.join(META, f'{char}-meta.json')
    old_meta_legacy = os.path.join(LEGACY, f'{char}-procedural-meta.json')
    if os.path.exists(old_meta) and not os.path.exists(old_meta_legacy):
        shutil.copy2(old_meta, old_meta_legacy)

    meta = os.path.join(META, f'{char}-meta.json')
    glow_bytes = build_roster_glow(char) if char == 'chrome-reaper' else None
    info = export_glb(out, m, base_bytes, normal_bytes, meta, extra_bones=helpers, emissive_png=glow_bytes)
    info['character'] = char
    info['source'] = source + '; Phase 05 PS2 art pass (matte material, continuous hands, fitted hair/face paint, silhouette profile, gear clearances)'
    info['phase'] = 8 if phase8 else (7 if phase7 else (6 if phase6 else (6 if char == 'simone-sparks' else (5 if char == 'vesper-hex' else (4 if char == 'marisol-vega' else 3)))))
    info['phase05ArtPass'] = True
    with open(meta, 'w') as f:
        json.dump(info, f, indent=2)
    # Also refresh the hero-meta alias used by the Phase 2 naming convention.
    with open(os.path.join(META, f'{char}-hero-meta.json'), 'w') as f:
        json.dump(info, f, indent=2)
    print(f"{char}: {info.get('triangles')} tris, {info.get('vertices')} verts, {os.path.getsize(out)} bytes")
    return info


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default='')
    ap.add_argument('--no-preview', action='store_true')
    args = ap.parse_args()
    ids = [i.strip() for i in args.only.split(',') if i.strip()] or ROSTER_IDS
    for c in ids:
        build(c, save_preview=not args.no_preview)
