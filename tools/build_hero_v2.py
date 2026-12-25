"""Build the Phase 2 Noah and Riot Rex prototypes from the CC0 Quaternius base."""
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
from hero_v2_atlas import build_atlas, uv_eye, uv_brow
from hero_v2_parts import (
    add_neck, add_shoulder_caps,
    add_noah_hoodie, add_noah_jeans, add_noah_sneakers, add_noah_hair, add_noah_glasses,
    add_riot_vest, add_riot_pants, add_riot_boots, add_riot_wraps, add_riot_mohawk, add_riot_piercings, add_riot_choker,
)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS = os.path.join(ROOT, 'public', 'models')
META = os.path.join(ROOT, 'docs', 'hero-roster')
PREVIEW = os.path.join(ROOT, 'tmp', 'p8', 'v2')

NOAH_CFG = {
    'torso_xz': 0.93, 'arm_xz': 0.90, 'leg_xz': 0.93, 'hand_xz': 0.98,
    'head_x': 0.98, 'head_z': 0.92, 'jaw': 0.98, 'cheek': 0.22, 'nose': 0.54,
    'eye_scale': 1.15, 'eye_y': -0.0025, 'brow_tilt': -0.003, 'brow_lift': 0.020, 'brow_scale_y': 1.0,
    'brow_scale_x': 1.12, 'brow_inner': 0.008, 'mouth_smile': 0.018,
}
RIOT_CFG = {
    'torso_xz': 0.78, 'arm_xz': 0.70, 'leg_xz': 0.88, 'hand_xz': 0.92,
    'head_x': 0.92, 'head_z': 0.92, 'jaw': 0.92, 'cheek': 0.10, 'nose': 0.72,
    'eye_scale': 1.14, 'eye_y': -0.0025, 'brow_tilt': 0.006, 'brow_lift': 0.022, 'brow_scale_y': 1.0,
    'brow_scale_x': 1.12, 'brow_inner': -0.002, 'mouth_sneer': 0.6,
}

KEEP = {
    'noah': {'head', 'head_side', 'nose', 'hand_l', 'hand_r'},
    'riot': {'head', 'head_side', 'nose', 'torso', 'arm_l', 'arm_r', 'hand_l', 'hand_r'},
}


def build(char):
    key = 'noah' if char == 'noah' else 'riot'
    q = load_quaternius()
    cfg = NOAH_CFG if key == 'noah' else RIOT_CFG
    labels, _ = component_labels(q['parts']['body'])
    m = Mesh()

    # Retargeted Quaternius skin: only the visible shells are kept.
    add_retargeted(m, q['parts']['body'], q, uv_scale=0.75,
                   deform=region_scale_deform(cfg), keep=KEEP[key], labels=labels)
    add_retargeted(m, q['parts']['eyes'], q, uv_map=uv_eye, deform=eye_deform(cfg))
    add_retargeted(m, q['parts']['brows'], q, uv_map=uv_brow, deform=head_only_deform(cfg))

    # Custom neck for both, plus bare shoulder caps for Riot.
    add_neck(m, char)
    if key == 'riot':
        add_shoulder_caps(m, char)
        add_riot_vest(m)
        add_riot_pants(m)
        add_riot_boots(m)
        add_riot_wraps(m)
        add_riot_mohawk(m)
        add_riot_piercings(m)
        add_riot_choker(m)
    else:
        add_noah_hoodie(m)
        add_noah_jeans(m)
        add_noah_sneakers(m)
        add_noah_hair(m)
        add_noah_glasses(m)

    os.makedirs(PREVIEW, exist_ok=True)
    base_bytes, normal_bytes = build_atlas(key, os.path.join(PREVIEW, f'atlas-{char}.png'))
    out = os.path.join(MODELS, f'{char}-hero.glb')
    meta = os.path.join(META, f'{char}-hero-meta.json')
    info = export_glb(out, m, base_bytes, normal_bytes, meta)
    info['character'] = char
    info['source'] = 'Quaternius Universal Base Characters (CC0 1.0) retargeted to OUCH 11-body rig'
    info['legacyFallback'] = f'public/models/legacy/{char}-hero-legacy.glb'
    with open(meta, 'w') as f:
        json.dump(info, f, indent=2)
    print(char, json.dumps(info, indent=2))
    return info


if __name__ == '__main__':
    os.makedirs(PREVIEW, exist_ok=True)
    for c in ('noah', 'riot-rex'):
        legacy_meta = os.path.join(META, f'{c}-hero-legacy-meta.json')
        cur_meta = os.path.join(META, f'{c}-hero-meta.json')
        if os.path.exists(cur_meta) and not os.path.exists(legacy_meta):
            shutil.copy2(cur_meta, legacy_meta)
    build('noah')
    build('riot-rex')
