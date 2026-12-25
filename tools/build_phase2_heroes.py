"""Build the four Phase 2 art-standard flyers (Noah, Riot Rex, Captain
Catastrophe, Bonehead) into public/models and docs/hero-roster.

Only these four GLBs are written.  All other flyers are untouched.
Usage: python3 tools/build_phase2_heroes.py [--only id,id]
"""
import argparse
import json
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from hero_mesh import Mesh, export_glb
from hero_v2_base import load_quaternius, component_labels
from hero_phase2_atlas import build_phase2_atlas, uvp
from hero_phase5 import apply_ps2_profile, add_bonehead_p5
from hero_phase2_noah_riot import build_noah, build_riot
from hero_phase2_captain import build_captain
from hero_phase2_bonehead import build_bonehead
from hero_phase3_rig import helpers_for, apply_rig_helpers

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS = os.path.join(ROOT, 'public', 'models')
META = os.path.join(ROOT, 'docs', 'hero-roster')
PREVIEW = os.path.join(ROOT, 'tmp', 'phase2')

SOURCES = {
    'noah': 'Quaternius Universal Base Characters Standard (CC0 1.0) head/eyes/brows retargeted to the OUCH 11-body rig; original Phase 2 hoodie, jeans, sneakers, hair, glasses, hands and atlas',
    'riot-rex': 'Quaternius Universal Base Characters Standard (CC0 1.0) head/eyes/brows/torso retargeted to the OUCH 11-body rig; original Phase 2 vest, pants, boots, hands, mohawk, piercings and atlas',
    'captain-catastrophe': 'Quaternius Universal Base Characters Standard (CC0 1.0) head/eyes/brows retargeted to the OUCH 11-body rig; original Phase 2 coat, breeches, boots, tricorn, beard, rapier, hands and atlas',
    'bonehead': 'Original Phase 2 skeleton geometry and atlas on the OUCH 11-body rig (no third-party art)',
}
CUSTOM = {
    'noah': build_noah,
    'riot-rex': build_riot,
    'captain-catastrophe': build_captain,
    'bonehead': build_bonehead,
}


def build(char, q, save_preview=True):
    m = Mesh()
    if char == 'bonehead':
        build_bonehead(m)
    else:
        labels, _ = component_labels(q['parts']['body'])
        CUSTOM[char](m, q, labels)
    # Phase 05 shared silhouette pass, then extra skeleton detail before rigging.
    apply_ps2_profile(m, char)
    if char == 'bonehead':
        add_bonehead_p5(m, uvfn=uvp)
    helpers = apply_rig_helpers(m, char)
    os.makedirs(PREVIEW, exist_ok=True)
    base_bytes, normal_bytes = build_phase2_atlas(char, os.path.join(PREVIEW, f'atlas-{char}.png') if save_preview else None)

    out_name = 'noah-hero.glb' if char == 'noah' else f'{char}-hero.glb'
    out = os.path.join(MODELS, out_name)
    meta = os.path.join(META, f'{char}-hero-meta.json')
    info = export_glb(out, m, base_bytes, normal_bytes, meta, extra_bones=helpers)
    glass_prims = 1 if len(m.glass_faces) else 0
    info.update({
        'character': char,
        'phase': 2,
        'phase05ArtPass': True,
        'source': SOURCES[char] + '; Phase 05 PS2 art pass (matte material, continuous hands, fitted hair/face paint, silhouette profile, gear clearances)',
        'drawCalls': 1 + glass_prims,
        'primitives': 1 + glass_prims,
        'textureMemoryMiB': round(2 * 1024 * 1024 * 4 * (4.0 / 3.0) / (1024 * 1024), 3),
        'textureMemoryNote': 'two 1024x1024 RGBA textures with full mip chain, estimate only',
        'license': 'CC0 1.0 for Quaternius base parts; original OUCH Phase 2 geometry and textures',
        'phase3Helpers': [n for n, _ in helpers],
        'driverBones': 11,
        'totalJoints': 11 + len(helpers),
    })
    with open(meta, 'w') as f:
        json.dump(info, f, indent=2)
    # keep the alternate metadata alias in sync for the roster tools
    alias = os.path.join(META, f'{char}-meta.json')
    with open(alias, 'w') as f:
        json.dump(info, f, indent=2)
    print(f"{char}: {info['triangles']} tris, {info['vertices']} verts, {info['bytes']} bytes, "
          f"{info['drawCalls']} draw calls")
    return info


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default='')
    ap.add_argument('--no-preview', action='store_true')
    args = ap.parse_args()
    ids = [i.strip() for i in args.only.split(',') if i.strip()] or ['noah', 'riot-rex', 'captain-catastrophe', 'bonehead']
    q = load_quaternius() if any(c != 'bonehead' for c in ids) else None
    for c in ids:
        build(c, q, save_preview=not args.no_preview)
