#!/usr/bin/env python3
"""Build the skinned hero GLB for one flyer or the whole roster.

No Blender or external models are used. Run from the project root:

    python3 tools/build_hero_glb.py                 # all 16 flyers
    python3 tools/build_hero_glb.py --only noah     # one flyer
    python3 tools/build_hero_glb.py --only viper-vale,jack-crash

Outputs:
    public/models/<id>-hero.glb            (noah-hero.glb for the starter)
    docs/hero-roster/<id>-meta.json
    docs/phase2-character-comparison/noah-hero-{meta.json,atlas.png,normal.png}
"""
import json
import os
import sys
import time
from concurrent.futures import ProcessPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from hero_mesh import Mesh, export_glb
from hero_texture import build_atlas
from hero_parts_head import build_head
from hero_parts_torso import build_torso
from hero_parts_limbs import build_limbs
from hero_cfg import FLYER_IDS, set_flyer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, 'public', 'models')
DOC_DIR = os.path.join(ROOT, 'docs', 'phase2-character-comparison')
ROSTER_DOCS = os.path.join(ROOT, 'docs', 'hero-roster')


def build_one(flyer_id):
    t0 = time.time()
    cfg = set_flyer(flyer_id)
    base_png, normal_png, atlas_img, normal_img = build_atlas()

    mesh = Mesh()
    head_start = len(mesh.pos)
    build_head(mesh)
    # Enlarge the head slightly about the neck base (PS2 comedy proportions)
    # and stretch it vertically per flyer for face-length variety.
    hx, hy, hz = 0.0, 0.50, 0.02
    hs = cfg['head_scale']
    tall = cfg.get('head_tall', 1.0)
    for i in range(head_start, len(mesh.pos)):
        px, py, pz = mesh.pos[i]
        mesh.pos[i] = (hx + (px - hx) * hs, hy + (py - hy) * hs * tall, hz + (pz - hz) * hs)
    build_torso(mesh)
    build_limbs(mesh)

    fname = 'noah-hero.glb' if flyer_id == 'noah' else f'{flyer_id}-hero.glb'
    glb_path = os.path.join(OUT_DIR, fname)
    meta_name = 'noah-hero-meta.json' if flyer_id == 'noah' else f'{flyer_id}-meta.json'
    meta_path = os.path.join(ROSTER_DOCS, meta_name)
    os.makedirs(ROSTER_DOCS, exist_ok=True)
    info = export_glb(glb_path, mesh, base_png, normal_png, meta_path)
    with open(meta_path) as f:
        meta = json.load(f)
    bmin, bmax = meta['boundsMin'], meta['boundsMax']
    meta.update({
        'id': flyer_id,
        'height': bmax[1] - bmin[1],
        'width': bmax[0] - bmin[0],
        'depth': bmax[2] - bmin[2],
        'baseColorPngBytes': len(base_png),
        'normalPngBytes': len(normal_png),
        'buildSeconds': round(time.time() - t0, 2),
    })
    with open(meta_path, 'w') as f:
        json.dump(meta, f, indent=2)
    if flyer_id == 'noah':
        with open(os.path.join(DOC_DIR, 'noah-hero-meta.json'), 'w') as f:
            json.dump(meta, f, indent=2)
        with open(os.path.join(DOC_DIR, 'noah-hero-atlas.png'), 'wb') as f:
            f.write(base_png)
        with open(os.path.join(DOC_DIR, 'noah-hero-normal.png'), 'wb') as f:
            f.write(normal_png)
    return {
        'id': flyer_id,
        'triangles': meta['triangles'],
        'vertices': meta['vertices'],
        'bytes': meta['bytes'],
        'height': round(meta['height'], 3),
        'seconds': meta['buildSeconds'],
    }


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    ids = list(FLYER_IDS)
    if '--only' in argv:
        wanted = argv[argv.index('--only') + 1]
        ids = [s.strip() for s in wanted.split(',') if s.strip()]
        for fid in ids:
            if fid not in FLYER_IDS:
                raise SystemExit(f'unknown flyer: {fid}')
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(DOC_DIR, exist_ok=True)
    os.makedirs(ROSTER_DOCS, exist_ok=True)
    t0 = time.time()
    if len(ids) == 1:
        results = [build_one(ids[0])]
    else:
        workers = min(6, len(ids))
        with ProcessPoolExecutor(max_workers=workers) as pool:
            results = list(pool.map(build_one, ids))
    for r in results:
        flag = '' if 8000 <= r['triangles'] <= 15000 else '  <-- OUT OF BUDGET'
        print(f"{r['id']:22s} {r['triangles']:6d} tris  {r['vertices']:6d} v  "
              f"{r['bytes'] / 1024:6.0f} KB  h={r['height']:.3f}  {r['seconds']:.1f}s{flag}")
    print(f'built {len(results)} flyer(s) in {time.time() - t0:.1f}s')


if __name__ == '__main__':
    main()
