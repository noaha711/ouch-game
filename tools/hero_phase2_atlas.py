"""Phase 2 art-standard atlas painter for Noah, Riot Rex, Captain and Bonehead.

The layout reuses the 1024 px atlas regions from the Quaternius-based pipeline
(768 px body block top-left and 256 px material strips) and fills the previously
unused bottom-right 256x256 block with dedicated steel, gold, inner-ear/cavity
and bow-tie swatches.  Every swatch is hand-painted procedurally: tailored
seams, stitched edges, stress folds, faded patches and worn leather instead of
uniform noise / diamond repeats.
"""
import io
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from hero_v2_base import QDIR
from hero_v2_atlas import (
    W, H, REGIONS as BASE_REGIONS, BROW_RECT, STUBBLE_RECT, FRAME_RECT,
    uv, uv_body, uv_brow, uv_stubble, uv_frame, uv_eye,
    _noise, _blur, _normal_from_height, _put_region,
)
from hero_v2_roster_atlas import _paint_body, _paint_eyes, _paint_brows
from hero_v2_roster_defs import base_def, C

# Disjoint Phase 2 layout.  The right column is repacked so leather2 and a
# separate frame strip exist, and the bottom of the column holds four small
# material islands (steel, gold, ear, bowtie).  No two regions overlap.
P2_REGIONS = {
    **BASE_REGIONS,
    'body': (0, 0, 768, 768),
    'hoodie': (768, 0, 1024, 224),
    'denim': (768, 224, 1024, 416),
    'leather': (768, 416, 1024, 512),
    'leather2': (768, 512, 1024, 600),
    'rib': (768, 600, 1024, 644),
    'shoe': (768, 644, 1024, 756),
    'sole': (768, 756, 1024, 804),
    'frame': (768, 804, 1024, 828),
    'metal': (768, 828, 1024, 864),
    'steel': (768, 864, 896, 944),
    'gold': (896, 864, 1024, 944),
    'ear': (768, 944, 896, 1024),
    'bowtie': (896, 944, 1024, 1024),
}


def uvp(region, u, v):
    x0, y0, x1, y1 = P2_REGIONS[region]
    # Keep every sample at least 4 px inside its swatch so bilinear filtering
    # and the mip chain never bleed colour from a neighbouring region.
    mu = min(0.45, 4.0 / max(1, x1 - x0))
    mv = min(0.45, 4.0 / max(1, y1 - y0))
    u = min(1.0 - mu, max(mu, float(u)))
    v = min(1.0 - mv, max(mv, float(v)))
    return ((x0 + u * (x1 - x0)) / W, (y0 + v * (y1 - y0)) / H)


def uv_skin_p2(u, v, v0=0.10, span=0.88):
    return uvp('skin', u, v0 + span * v)


# ------------------------------------------------------------------ colour defs
P2_DEFS = {
    'noah': base_def(
        skin=C(0xd29a72),
        hair=(C(0x22140d), C(0x5b3722)),
        sclera=C(0xf6f0e4), brow=C(0x38241a),
        lip_up=C(0xa66c5e), lip_lo=C(0xba8272),
        colors={
            'hoodie': C(0x2c3a55), 'denim': C(0x33587e), 'leather': C(0x4a3628),
            'shoe': C(0x242c3c), 'sole': C(0xe8e2d2), 'rib': C(0x222e47),
            'metal': C(0xaeb8c6), 'tank': C(0xeee8da), 'hair': C(0x3a261a),
            'skin': C(0xd29a72), 'frame': C(0x1a1c22),
            'steel': C(0xb4bec9), 'gold': C(0xd8ae4e), 'ear': C(0x7c4a3c),
            'bowtie': C(0x1a1c22), 'leather2': C(0x2a2a2e),
        },
        patterns={
            'hoodie': 'knit_navy', 'denim': 'denim_wash', 'rib': 'knit_rib',
            'shoe': 'shoe_canvas', 'sole': 'sole_rubber', 'tank': 'shirt_linen',
            'metal': 'steel_brushed', 'steel': 'steel_brushed', 'gold': 'gold_brass',
            'ear': 'ear_inner', 'bowtie': 'satin_black', 'hair': 'hair_strands',
            'skin': 'skin_flat', 'leather': 'leather_brown',
        },
        deform={
            'torso_xz': 0.94, 'arm_xz': 0.90, 'leg_xz': 0.94, 'hand_xz': 1.0,
            'head_x': 0.99, 'head_z': 0.93, 'jaw': 0.94, 'cheek': 0.26, 'nose': 0.82,
            'eye_scale': 1.08, 'eye_y': -0.001, 'brow_tilt': -0.002, 'brow_lift': 0.003,
            'brow_scale_y': 0.95, 'brow_scale_x': 1.02, 'brow_inner': 0.003,
            'mouth_smile': 0.004, 'eye_open': 0.003,
        },
        face={'mouth': 'closed', 'mouth_w': 17.0, 'smile': 0.003, 'blush': 0.26,
              'freckles': 16, 'stubble': 0.16, 'age_lines': 0.0, 'lipstick': 0.0},
        hair_style='noah', top_style='hoodie', sleeve='long', bottom_style='jeans',
        footwear='sneakers',
    ),
    'riot-rex': base_def(
        skin=C(0xc28c64),
        hair=(C(0x1e1510), C(0x3e2c20)),
        iris=(C(0x62b8e8), C(0x2a78b8), C(0x123a5c)),
        sclera=C(0xf2eee6), brow=C(0x2a1b14),
        lip_up=C(0x9a6054), lip_lo=C(0xb07466),
        colors={
            'hoodie': C(0x2a2422), 'denim': C(0x26272d), 'leather': C(0x211a1a),
            'shoe': C(0x1a1718), 'sole': C(0x121114), 'rib': C(0x8e1f2a),
            'metal': C(0xa9b0ba), 'tank': C(0xd9d2c2), 'hair': C(0xd43a2a),
            'skin': C(0xc28c64), 'frame': C(0x131216),
            'steel': C(0xb2bac5), 'gold': C(0xc9a44e), 'ear': C(0x74463a),
            'bowtie': C(0x17161b), 'leather2': C(0x342a26),
        },
        patterns={
            'hoodie': 'canvas_dark', 'denim': 'canvas_dark', 'leather': 'leather_worn',
            'leather2': 'leather_worn', 'shoe': 'boot_leather', 'sole': 'sole_rubber',
            'rib': 'crimson_cloth', 'metal': 'steel_brushed', 'steel': 'steel_brushed',
            'gold': 'gold_brass', 'tank': 'bandage_clean', 'ear': 'ear_inner',
            'bowtie': 'satin_black', 'hair': 'hair_crest', 'skin': 'skin_flat',
        },
        deform={
            'torso_xz': 0.88, 'arm_xz': 0.86, 'leg_xz': 0.94, 'hand_xz': 1.0,
            'head_x': 0.88, 'head_z': 0.94, 'jaw': 0.80, 'cheek': 0.03, 'nose': 0.86,
            'eye_scale': 1.16, 'eye_y': -0.003, 'brow_tilt': 0.010, 'brow_lift': 0.025,
            'brow_scale_y': 0.74, 'brow_scale_x': 1.12, 'brow_inner': 0.008,
            'mouth_sneer': 0.72, 'eye_open': 0.006,
        },
        face={'mouth': 'grin', 'mouth_w': 23.0, 'mouth_open': 2.0, 'smile': 0.002,
              'freckles': 0, 'blush': 0.14, 'scar': 'brow', 'stubble': 0.12,
              'eyeliner': 0.35, 'age_lines': 0.10},
        hair_style='mohawk', top_style='vest', sleeve='none', bottom_style='pants',
        footwear='combat_boots',
    ),
    'captain-catastrophe': base_def(
        skin=C(0xc68a62),
        hair=(C(0x1a120e), C(0x4a3424)),
        iris=(C(0x8ab4e0), C(0x3a6aa0), C(0x16304e)),
        sclera=C(0xf4eee2), brow=C(0x1e1612),
        lip_up=C(0x965a52), lip_lo=C(0xac6e62),
        colors={
            'hoodie': C(0x223a5c), 'denim': C(0x2a2f3a), 'leather': C(0x5a3a24),
            'leather2': C(0x3a2418), 'shoe': C(0x3e281a), 'sole': C(0x17110d), 'rib': C(0x9e2632),
            'metal': C(0xd8b250), 'tank': C(0xeee6d4), 'hair': C(0x2a1b13),
            'skin': C(0xc68a62), 'frame': C(0x1c1a1c),
            'steel': C(0xc8d0da), 'gold': C(0xdcb64e), 'ear': C(0x7a4638),
            'bowtie': C(0x17161b),
        },
        patterns={
            'hoodie': 'coat_navy', 'denim': 'trouser_charcoal', 'leather': 'leather_brown',
            'leather2': 'leather_brown', 'shoe': 'boot_leather', 'sole': 'sole_rubber',
            'rib': 'crimson_cloth', 'metal': 'gold_brass', 'steel': 'steel_blade',
            'gold': 'gold_brass', 'tank': 'shirt_linen', 'ear': 'ear_inner',
            'bowtie': 'satin_black', 'hair': 'hair_strands', 'skin': 'skin_flat',
        },
        deform={
            'torso_xz': 1.00, 'arm_xz': 0.96, 'leg_xz': 0.95, 'hand_xz': 1.0,
            'head_x': 0.99, 'head_z': 0.96, 'jaw': 1.04, 'cheek': 0.12, 'nose': 0.90,
            'eye_scale': 1.08, 'eye_y': -0.001, 'brow_tilt': -0.005, 'brow_lift': 0.017,
            'brow_scale_y': 1.05, 'brow_scale_x': 1.12, 'brow_inner': 0.0,
        },
        face={'mouth': 'closed', 'mouth_w': 23.0, 'smile': 0.004, 'blush': 0.22,
              'age_lines': 0.45, 'stubble': 0.62, 'beard': 0.0, 'lipstick': 0.0},
        hair_style='wavy', top_style='long_coat', sleeve='long', bottom_style='breeches',
        footwear='tall_boots',
    ),
    'bonehead': base_def(
        skin=C(0xe8e0cc),
        hair=(C(0xd8b66c), C(0xf0d28e)),
        iris=(C(0x1c140f), C(0x1c140f), C(0x0c0806)), sclera=C(0x1c140f),
        brow=C(0x2a2620), lip_up=C(0x0a0a0c), lip_lo=C(0x0a0a0c),
        colors={
            'hoodie': C(0x2a2a30), 'denim': C(0x2a2a30), 'leather': C(0x3e2a1e),
            'leather2': C(0x2a1c14), 'shoe': C(0x3a2a1e), 'sole': C(0x1a1612), 'rib': C(0xd8b56e),
            'metal': C(0xd8b04a), 'tank': C(0xe8e0cc), 'hair': C(0xdcc596),
            'skin': C(0xe8e0cc), 'frame': C(0x2a1c14),
            'steel': C(0xb4bec9), 'gold': C(0xdcb64e), 'ear': C(0x2e1e16),
            'bowtie': C(0x17161c),
        },
        patterns={
            'tank': 'bone_ivory', 'rib': 'bone_old', 'hair': 'cartilage', 'ear': 'cavity',
            'bowtie': 'satin_black', 'metal': 'gold_brass', 'gold': 'gold_brass',
            'steel': 'steel_brushed', 'skin': 'skin_flat', 'leather': 'leather_brown',
            'hoodie': 'canvas_dark', 'denim': 'canvas_dark', 'shoe': 'boot_leather',
            'sole': 'sole_rubber', 'leather2': 'leather_worn',
        },
        face={'mouth': 'none'},
        hair_style='none', top_style='skeleton', sleeve='none', bottom_style='skeleton',
        footwear='skeleton',
    ),
}


# ------------------------------------------------------------------ swatch painters
def _grid(n=256):
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    return xx / (n - 1.0), yy / (n - 1.0), xx, yy


def _broad(n, seed, scale=18.0):
    return _noise((n, n), seed, scale)


def _stitch_layer(n, lines):
    """lines: list of (kind, pos, width, dash, color, alpha)."""
    out = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(out)
    for kind, pos, width, dash, col, alpha in lines:
        rgba = tuple(col) + (alpha,)
        if kind == 'v':
            x = int(pos * (n - 1))
            y = 0 if dash <= 0 else 2
            while y < n:
                d.line([(x, y), (x, min(n - 1, y + dash))], fill=rgba, width=max(1, int(width)))
                y += max(2, dash * 2 + 2)
        else:
            y = int(pos * (n - 1))
            x = 0 if dash <= 0 else 2
            while x < n:
                d.line([(x, y), (min(n - 1, x + dash), y)], fill=rgba, width=max(1, int(width)))
                x += max(2, dash * 2 + 2)
    return np.asarray(out, dtype=np.float32)


def _over(img, layer):
    a = layer[..., 3:4] / 255.0
    return img * (1.0 - a) + layer[..., :3] * a


def _fabric_p2(defn, region, seed=300):
    colors = defn['colors']
    base = np.array(colors.get(region, (128, 128, 128)), np.float32)
    pat = defn.get('patterns', {}).get(region, '')
    n = 256
    u, v, xx, yy = _grid(n)
    grain = _noise((n, n), seed, 2.2) * 0.55 + _noise((n, n), seed + 1, 9.0) * 0.45
    broad = _broad(n, seed + 2, 22.0)
    height = 0.30 + 0.25 * grain

    if pat == 'skin_flat':
        img = np.zeros((n, n, 3), np.float32)
        img[:] = base
        sh = (0.95 + 0.06 * broad + 0.03 * grain)[..., None]
        img *= sh
        height = 0.35 + 0.08 * grain
        return img, height

    img = np.zeros((n, n, 3), np.float32)
    img[:] = base
    lines = []

    if pat == 'knit_navy':
        # heather jersey: fine vertical wales, soft large folds, a tailored
        # shoulder seam and side seam stitches.  No diamond repeat.
        wales = 0.5 + 0.5 * np.sin(xx * 2.55)
        fine = 0.5 + 0.5 * np.sin(xx * 5.1 + 0.7)
        img *= (0.905 + 0.060 * wales + 0.022 * fine + 0.050 * grain + 0.055 * (broad - 0.5))[..., None]
        folds = np.sin(yy * 0.055 + np.sin(xx * 0.03) * 1.3) * 0.026
        folds += np.sin(yy * 0.11 + xx * 0.02) * 0.014 * np.clip((v - 0.55) / 0.45, 0, 1)
        img *= (1.0 + folds)[..., None]
        # faded stress pulls at the pocket / elbow band
        fade = np.exp(-((v - 0.58) / 0.10) ** 2) * (0.04 + 0.05 * broad)
        img += (np.array([92, 112, 148], np.float32) - img) * fade[..., None] * 0.55
        # side seam (u=0.25) and chest seam
        lines += [('v', 0.25, 2, 5, (18, 24, 40), 150), ('v', 0.75, 1, 4, (20, 26, 42), 95),
                  ('h', 0.17, 1, 5, (16, 22, 36), 90)]
        height = 0.28 + 0.34 * wales + 0.10 * grain + 0.06 * folds

    elif pat == 'knit_rib':
        wales = 0.5 + 0.5 * np.sin(xx * 20.0)
        img *= (0.80 + 0.30 * wales + 0.06 * grain)[..., None]
        # tight fold shadow at the cuff edge
        img *= (0.92 + 0.12 * np.clip(yy / 40.0, 0, 1))[..., None]
        height = 0.20 + 0.72 * wales + 0.06 * grain

    elif pat == 'denim_wash':
        # washed indigo: subtle twill, large-scale fades, knee whiskers, ochre
        # outseam stitching and a turned-cuff band.  No diamond lattice.
        twill = 0.5 + 0.5 * np.sin((xx + yy * 2.2) * 1.9)
        img *= (0.90 + 0.055 * twill + 0.045 * grain + 0.085 * (broad - 0.5))[..., None]
        # large indigo fade clouds
        f1 = np.exp(-((u - 0.72) / 0.26) ** 2) * np.exp(-((v - 0.30) / 0.24) ** 2)
        f2 = np.exp(-((u - 0.22) / 0.20) ** 2) * np.exp(-((v - 0.56) / 0.12) ** 2)
        fade_col = np.array([104, 138, 176], np.float32)
        img += (fade_col - img) * (0.32 * f1 + 0.24 * f2)[..., None]
        # knee whiskers / creases
        for k in range(5):
            yv = 0.50 + k * 0.023
            wv = np.exp(-((v - yv - 0.025 * np.sin(u * 5.0 + k)) / 0.007) ** 2)
            img *= (1.0 - 0.095 * wv)[..., None]
            img += np.array([74, 102, 138], np.float32) * (0.045 * wv[..., None])
        # cuff band is lighter and cleanly stitched
        cuff = (v > 0.905)
        img[cuff] = img[cuff] * 0.72 + np.array([106, 136, 170], np.float32) * 0.28
        img *= (1.0 - 0.12 * np.exp(-((v - 0.905) / 0.008) ** 2))[..., None]
        lines += [('v', 0.25, 2, 5, (186, 142, 72), 185), ('v', 0.75, 1, 4, (166, 122, 62), 150),
                  ('h', 0.905, 1, 5, (164, 124, 66), 140)]
        height = 0.28 + 0.24 * twill + 0.10 * grain

    elif pat == 'canvas_dark':
        # black/charcoal canvas: diagonal weave, rubbed grey scuffs and stress folds
        weave = 0.5 + 0.5 * np.sin((xx - yy) * 1.7)
        img *= (0.88 + 0.075 * weave + 0.055 * grain + 0.075 * (broad - 0.5))[..., None]
        folds = np.exp(-((v - 0.44) / 0.07) ** 2) * (0.5 + 0.5 * np.sin(u * 13.0 + 1.0)) * 0.16
        img *= (1.0 - folds)[..., None]
        fade = np.exp(-((u - 0.32) / 0.25) ** 2) * np.exp(-((v - 0.62) / 0.12) ** 2)
        img += (np.array([88, 86, 86], np.float32) - img) * (0.16 * fade)[..., None]
        lines += [('v', 0.25, 2, 5, (98, 88, 78), 120), ('v', 0.75, 1, 4, (86, 78, 70), 90)]
        height = 0.28 + 0.26 * weave + 0.08 * grain

    elif pat == 'leather_worn':
        # worn black leather: soft crease network, lighter scuffed patches along
        # edges and seam stitches.  Low pixel noise, no uniform speckle.
        creases = _blur(_noise((n, n), seed + 5, 12.0), 2.2)
        scuff = _blur(_noise((n, n), seed + 6, 26.0), 3.5)
        img *= (0.86 + 0.15 * (creases - 0.5) + 0.08 * (scuff - 0.5))[..., None]
        # warm brown edge wear near top/bottom and one elbow/rub patch
        wear = np.clip(1.0 - np.minimum(v, 1 - v) / 0.10, 0, 1) * 0.55
        patch = np.exp(-((u - 0.66) / 0.13) ** 2) * np.exp(-((v - 0.36) / 0.10) ** 2)
        wc = np.array([104, 74, 54], np.float32)
        img += (wc - img) * np.clip(wear + 0.42 * patch * scuff, 0, 0.75)[..., None] * 0.62
        # crisp creases at the waist and elbow
        for yv, amp in ((0.72, 0.14), (0.60, 0.10), (0.24, 0.10)):
            cr = np.exp(-((v - yv - 0.030 * np.sin(u * 9.0)) / 0.007) ** 2)
            img *= (1.0 - amp * cr)[..., None]
        lines += [('v', 0.04, 2, 5, (142, 110, 78), 150), ('v', 0.96, 2, 5, (142, 110, 78), 150),
                  ('h', 0.96, 2, 5, (150, 116, 82), 145)]
        height = 0.30 + 0.32 * creases + 0.10 * grain

    elif pat == 'leather_brown':
        creases = _blur(_noise((n, n), seed + 5, 11.0), 2.0)
        img *= (0.86 + 0.18 * (creases - 0.5) + 0.06 * grain)[..., None]
        # polished highlight band and dark burnished edge
        shine = np.exp(-((v - 0.30) / 0.11) ** 2) * (0.35 + 0.35 * broad)
        img += np.array([196, 146, 92], np.float32) * (0.24 * shine[..., None])
        edge = np.clip(1.0 - np.minimum(v, 1 - v) / 0.08, 0, 1)
        img *= (1.0 - 0.20 * edge)[..., None]
        lines += [('v', 0.05, 2, 5, (186, 146, 92), 140), ('h', 0.94, 2, 5, (172, 132, 82), 130)]
        height = 0.28 + 0.30 * creases + 0.08 * grain

    elif pat == 'coat_navy':
        # tailored navy wool: vertical twill, broad panel shading, sleeve folds,
        # worn lighter shoulder/pocket patch, stitched front seam.
        twill = 0.5 + 0.5 * np.sin((xx + yy * 0.6) * 2.1)
        img *= (0.89 + 0.060 * twill + 0.050 * grain + 0.070 * (broad - 0.5))[..., None]
        # elbow/wrist fold shadows
        folds = np.exp(-((v - 0.46) / 0.06) ** 2) * (0.5 + 0.5 * np.sin(u * 11.0 + 0.8)) * 0.17
        folds += np.exp(-((v - 0.56) / 0.05) ** 2) * (0.5 + 0.5 * np.sin(u * 11.0 + 2.1)) * 0.10
        img *= (1.0 - folds)[..., None]
        worn = np.exp(-((u - 0.68) / 0.24) ** 2) * np.exp(-((v - 0.22) / 0.14) ** 2)
        img += (np.array([68, 88, 120], np.float32) - img) * (0.24 * worn)[..., None]
        lines += [('v', 0.25, 2, 5, (182, 142, 72), 175), ('v', 0.75, 1, 4, (166, 128, 66), 135),
                  ('h', 0.17, 1, 5, (160, 124, 64), 120), ('h', 0.92, 1, 6, (166, 128, 66), 140)]
        height = 0.28 + 0.26 * twill + 0.10 * grain

    elif pat == 'shirt_linen':
        # cream linen with soft vertical creases and a placket shadow
        slub = _blur(_noise((n, n), seed + 7, 16.0), 1.2)
        img *= (0.935 + 0.055 * (slub - 0.5) + 0.028 * grain)[..., None]
        crease = np.exp(-((u - 0.50) / 0.035) ** 2) * 0.14
        img *= (1.0 - crease)[..., None]
        for k in range(3):
            cr = np.exp(-((u - (0.22 + k * 0.27) - 0.03 * np.sin(v * 7)) / 0.014) ** 2)
            img *= (1.0 - 0.08 * cr)[..., None]
        lines += [('v', 0.60, 1, 4, (166, 146, 116), 110)]
        height = 0.30 + 0.20 * slub + 0.06 * grain

    elif pat == 'trouser_charcoal':
        twill = 0.5 + 0.5 * np.sin((xx + yy * 1.6) * 1.8)
        img *= (0.90 + 0.050 * twill + 0.045 * grain + 0.065 * (broad - 0.5))[..., None]
        # pressed crease down the centre of each leg and knee shadows
        crease = np.exp(-((v - 0.55) / 0.05) ** 2) * 0.14
        img *= (1.0 - crease)[..., None]
        img *= (1.0 - 0.10 * np.exp(-((u - 0.04) / 0.02) ** 2))[..., None]
        lines += [('v', 0.25, 2, 5, (128, 112, 88), 125), ('v', 0.75, 1, 4, (112, 100, 80), 100)]
        height = 0.30 + 0.18 * twill + 0.08 * grain

    elif pat == 'shoe_canvas':
        # navy canvas sneaker upper with stitched side panel and rubber edge
        twill = 0.5 + 0.5 * np.sin((xx * 1.2 + yy * 0.7) * 2.0)
        img *= (0.90 + 0.07 * twill + 0.05 * grain + 0.06 * (broad - 0.5))[..., None]
        # lighter side panel strip
        side = np.exp(-((u - 0.52) / 0.10) ** 2)
        img += (np.array([74, 92, 120], np.float32) - img) * (0.42 * side)[..., None]
        lines += [('v', 0.20, 2, 4, (208, 190, 150), 170), ('v', 0.80, 2, 4, (208, 190, 150), 170),
                  ('h', 0.50, 2, 4, (214, 196, 156), 160)]
        height = 0.28 + 0.22 * twill + 0.08 * grain

    elif pat == 'boot_leather':
        creases = _blur(_noise((n, n), seed + 5, 10.0), 2.0)
        img *= (0.84 + 0.20 * (creases - 0.5) + 0.06 * grain)[..., None]
        # toe/ankle flex creases
        for yv, amp in ((0.70, 0.18), (0.76, 0.12), (0.30, 0.10)):
            cr = np.exp(-((v - yv - 0.04 * np.sin(u * 7.0 + yv * 9)) / 0.010) ** 2)
            img *= (1.0 - amp * cr)[..., None]
        scuff = np.exp(-((u - 0.36) / 0.12) ** 2) * np.exp(-((v - 0.78) / 0.09) ** 2)
        img += np.array([96, 84, 72], np.float32) * (0.22 * scuff[..., None])
        lines += [('v', 0.08, 2, 5, (160, 132, 96), 125), ('v', 0.92, 2, 5, (160, 132, 96), 125)]
        height = 0.30 + 0.32 * creases + 0.08 * grain

    elif pat == 'sole_rubber':
        # cream / black rubber sole with sidewall feather line and tread grooves
        img *= (0.93 + 0.06 * grain)[..., None]
        img *= (1.0 - 0.16 * np.exp(-((v - 0.45) / 0.030) ** 2))[..., None]
        tread = (np.abs(((u * 16.0) % 1.0) - 0.5) < 0.13) & (v > 0.55)
        img[tread] *= 0.70
        # road dirt low on the sidewall
        dirt = np.clip((v - 0.62) / 0.38, 0, 1) * (0.25 + 0.25 * broad)
        img += (np.array([96, 86, 72], np.float32) - img) * (0.20 * dirt)[..., None]
        height = 0.38 + 0.24 * np.sin(v * 50.0) * (v > 0.5) + 0.05 * grain

    elif pat == 'crimson_cloth':
        twill = 0.5 + 0.5 * np.sin((xx + yy) * 1.9)
        img *= (0.88 + 0.08 * twill + 0.05 * grain + 0.07 * (broad - 0.5))[..., None]
        folds = np.sin(yy * 0.07 + np.sin(xx * 0.04) * 1.5) * 0.06
        img *= (1.0 + folds)[..., None]
        lines += [('v', 0.08, 1, 4, (224, 186, 148), 110), ('v', 0.92, 1, 4, (224, 186, 148), 110)]
        height = 0.30 + 0.22 * twill + 0.08 * grain

    elif pat == 'bandage_clean':
        # rolled bandage / raw band fabric: wrap ridges run around the limb (u)
        ridges = 0.5 + 0.5 * np.sin(yy * 0.42 + np.sin(xx * 0.05) * 1.3)
        img *= (0.88 + 0.10 * ridges + 0.04 * grain + 0.04 * (broad - 0.5))[..., None]
        for sy in (0.18, 0.42, 0.66, 0.88):
            img *= (1.0 - 0.13 * np.exp(-((v - sy) / 0.010) ** 2))[..., None]
        lines += [('h', 0.20, 1, 4, (120, 112, 98), 90), ('h', 0.64, 1, 4, (120, 112, 98), 90)]
        height = 0.28 + 0.46 * ridges + 0.06 * grain

    elif pat == 'steel_brushed':
        brushed = _noise((n, n), seed + 8, 20.0)
        bands = 0.5 + 0.5 * np.sin(yy * 140.0 + np.sin(xx * 0.03) * 4.0)
        # subtle horizontal brushing with a bright diagonal highlight
        img *= (0.72 + 0.18 * bands + 0.18 * (brushed - 0.5))[..., None]
        hi = np.exp(-((u * 0.6 + v * 0.4 - 0.42) / 0.10) ** 2) * 0.40
        img += np.array([235, 240, 248], np.float32) * hi[..., None]
        edge = np.clip(1.0 - np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v)) / 0.09, 0, 1)
        img *= (1.0 - 0.20 * edge)[..., None]
        height = 0.35 + 0.16 * bands + 0.05 * grain

    elif pat == 'steel_blade':
        # bright tapered blade steel: long lengthwise brushed streaks and a
        # restrained fuller highlight down the centre.
        streak = _noise((n, n), seed + 8, 24.0)
        bands = 0.5 + 0.5 * np.sin(yy * 150.0 + np.sin(xx * 0.025) * 4.0)
        img *= (0.84 + 0.10 * bands + 0.14 * (streak - 0.5))[..., None]
        fuller = np.exp(-((u - 0.5) / 0.13) ** 2)
        img += np.array([246, 250, 255], np.float32) * (0.30 * fuller[..., None])
        img *= (1.0 - 0.18 * np.clip(1.0 - np.minimum(u, 1 - u) / 0.12, 0, 1))[..., None]
        height = 0.36 + 0.12 * bands

    elif pat == 'gold_brass':
        bands = 0.5 + 0.5 * np.sin((xx + yy) * 80.0)
        brushed = _noise((n, n), seed + 8, 16.0)
        img *= (0.86 + 0.08 * bands + 0.08 * (brushed - 0.5))[..., None]
        hi = np.exp(-((u * 0.5 + v * 0.5 - 0.40) / 0.11) ** 2) * 0.38
        img += np.array([255, 240, 186], np.float32) * hi[..., None]
        edge = np.clip(1.0 - np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v)) / 0.10, 0, 1)
        img *= (1.0 - 0.26 * edge)[..., None]
        height = 0.36 + 0.10 * bands

    elif pat == 'ear_inner':
        img *= (0.86 + 0.18 * (broad - 0.5) + 0.04 * grain)[..., None]
        height = 0.36 + 0.08 * grain

    elif pat == 'satin_black':
        folds = 0.5 + 0.5 * np.sin(yy * 0.10 + np.sin(xx * 0.05) * 1.2)
        img *= (0.72 + 0.24 * folds + 0.05 * grain)[..., None]
        hi = np.exp(-((v - 0.35 - 0.1 * np.sin(u * 6.0)) / 0.07) ** 2) * 0.55
        img += np.array([104, 108, 124], np.float32) * (0.28 * hi[..., None])
        height = 0.32 + 0.20 * folds

    elif pat == 'bone_ivory':
        # warm ivory bone: broad soft tonal variation, sparse pores and a few
        # hairline cracks.  No pepper-noise over the whole surface.
        broad2 = _blur(_noise((n, n), seed + 4, 24.0), 4.0)
        img = np.zeros((n, n, 3), np.float32)
        img[:] = np.array([236, 228, 210], np.float32)
        img *= (0.94 + 0.09 * (broad2 - 0.5))[..., None]
        # warm ochre in recesses, pale cream on ridges
        img += np.array([16, 10, -4], np.float32) * (0.5 - broad2)[..., None]
        pores = _noise((n, n), seed + 9, 3.0)
        pore_mask = pores > 0.965
        img[pore_mask] *= 0.86
        lines += [('v', 0.12, 1, 7, (148, 126, 94), 95), ('v', 0.55, 1, 5, (154, 132, 98), 80),
                  ('h', 0.82, 1, 6, (152, 130, 96), 80)]
        height = 0.35 + 0.24 * broad2 + 0.06 * grain

    elif pat == 'bone_old':
        # the yellowed arm bone: warmer, darker pools in the recesses, dry specks
        broad2 = _blur(_noise((n, n), seed + 4, 22.0), 3.5)
        img = np.zeros((n, n, 3), np.float32)
        img[:] = np.array([217, 180, 106], np.float32)
        img *= (0.90 + 0.14 * (broad2 - 0.5))[..., None]
        img[..., 2] *= (0.88 + 0.10 * broad2)
        specks = _noise((n, n), seed + 9, 2.5)
        img[specks > 0.955] *= 0.82
        lines += [('v', 0.18, 1, 6, (126, 94, 48), 130), ('v', 0.64, 1, 5, (134, 100, 52), 110),
                  ('h', 0.76, 1, 5, (130, 96, 50), 105)]
        height = 0.35 + 0.20 * broad2 + 0.08 * grain

    elif pat == 'cartilage':
        # costal cartilage: slightly darker, smoother, amber-tinted
        broad2 = _blur(_noise((n, n), seed + 4, 20.0), 3.0)
        img = np.zeros((n, n, 3), np.float32)
        img[:] = np.array([220, 196, 146], np.float32)
        img *= (0.93 + 0.10 * (broad2 - 0.5) + 0.035 * grain)[..., None]
        img *= (1.0 - 0.08 * np.abs(np.sin(yy * 0.08 + xx * 0.01)))[..., None]
        height = 0.34 + 0.12 * broad2 + 0.04 * grain

    elif pat == 'cavity':
        img = np.zeros((n, n, 3), np.float32)
        img[:] = np.array([34, 22, 16], np.float32)
        img *= (0.80 + 0.35 * _noise((n, n), seed + 6, 8.0))[..., None]
        height = 0.30 + 0.06 * grain

    elif pat == 'hair_strands':
        img[:] = base
        height = 0.30 + 0.20 * grain

    elif pat == 'hair_crest':
        # crest: vivid red strands with dark roots and hot tips
        dark = np.array([92, 16, 16], np.float32)
        light = np.array([238, 62, 42], np.float32)
        flows = 0.5 + 0.5 * np.sin(xx * 2.8 + np.sin(yy * 0.05) * 1.8)
        strand = _noise((n, n), seed + 3, 3.0) * 0.6 + flows * 0.4
        t = np.clip(0.10 + 0.62 * strand + 0.26 * v, 0, 1)
        img = dark + (light - dark) * t[..., None]
        height = 0.28 + 0.42 * flows + 0.10 * grain

    else:
        img *= (0.92 + 0.10 * grain + 0.05 * (broad - 0.5))[..., None]

    if lines:
        img = _over(img, _stitch_layer(n, lines))
    return np.clip(img, 0, 255), height


def _paint_noah_body(defn):
    """Recolour the Quaternius skin map while keeping its facial planes.

    The shared Phase 2 painter flattens the source face to almost one colour.
    Noah keeps a controlled amount of the source cheek/jaw/nose light and shade,
    then gets restrained painted shadows, fuller lips, fine stubble and freckles.
    """
    src = Image.open(os.path.join(QDIR, 'T_Superhero_Male_Dark.png')).convert('RGB').resize((768, 768), Image.LANCZOS)
    a = np.asarray(src, dtype=np.float32) / 255.0
    lum = 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]
    mean = float(lum[55:360, 15:330].mean())
    rel = lum / max(mean, 0.05)
    ratio = np.clip(1.0 + (rel - 1.0) * 0.62, 0.66, 1.28)
    target = np.array(defn['skin'], np.float32) / 255.0
    out = np.clip(target[None, None, :] * ratio[..., None], 0, 1)
    img = Image.fromarray((out * 255).astype(np.uint8))
    img = img.filter(ImageFilter.GaussianBlur(0.7))
    return _paint_noah_face(img, defn)


def _paint_noah_face(img, defn):
    f = defn['face']
    skin = tuple(int(c) for c in defn['skin'])
    mx, my = 139.5, 204.5
    eyes = ((106.5, 137.0), (182.5, 135.5))

    # --- broad, soft planes (cheeks, jaw, nose, eye sockets) -----------------
    soft = Image.new('RGBA', img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(soft, 'RGBA')
    # calm the baked source iris ghosts so the real eyeballs read cleanly
    for ex, ey in eyes:
        d.ellipse((ex - 24, ey - 12, ex + 24, ey + 12), fill=skin + (225,))
        d.ellipse((ex - 19, ey - 8, ex + 19, ey + 8), fill=tuple(min(255, c + 8) for c in skin) + (150,))
        d.ellipse((ex - 18, ey + 8, ex + 18, ey + 14), fill=(148, 94, 72, 34))
    # brow ridge and eye socket depth
    for ex, ey in eyes:
        d.arc((ex - 22, ey - 18, ex + 22, ey + 4), 205, 335, fill=(114, 68, 50, 62), width=4)
    # cheekbone lift and the shadow tucked beneath it
    for cx, sign in ((93, -1), (186, 1)):
        d.ellipse((cx - 22, 174, cx + 22, 188), fill=(248, 214, 184, 34))
        d.ellipse((cx - 27, 192, cx + 27, 206), fill=(136, 80, 58, 34))
    # jaw contour and chin plane
    for cx in (64, 215):
        d.ellipse((cx - 30, 225, cx + 30, 286), fill=(122, 72, 52, 30))
    d.ellipse((mx - 15, 226, mx + 15, 236), fill=(250, 220, 192, 38))
    d.ellipse((mx - 21, 235, mx + 21, 246), fill=(124, 74, 54, 30))
    # nose bridge highlight and side planes
    d.line((mx, 131, mx, 164), fill=(252, 224, 198, 42), width=4)
    d.line((mx - 9, 138, mx - 9, 166), fill=(124, 72, 52, 34), width=3)
    d.line((mx + 9, 138, mx + 9, 166), fill=(124, 72, 52, 34), width=3)
    d.ellipse((mx - 6, 169, mx + 6, 177), fill=(252, 224, 198, 40))
    # philtrum and the shadow under the lower lip
    d.line((mx, 185, mx, 196), fill=(120, 72, 54, 32), width=2)
    d.ellipse((mx - 17, 214, mx + 17, 224), fill=(112, 66, 50, 42))
    soft = soft.filter(ImageFilter.GaussianBlur(2.1))
    img = Image.alpha_composite(img.convert('RGBA'), soft).convert('RGB')

    # --- gentle warm blush ---------------------------------------------------
    blush = f.get('blush', 0.25)
    if blush > 0:
        bl = Image.new('RGBA', img.size, (0, 0, 0, 0))
        bd = ImageDraw.Draw(bl, 'RGBA')
        for cx in (92, 187):
            bd.ellipse((cx - 27, 168, cx + 27, 192), fill=(192, 108, 88, int(32 * blush)))
        bl = bl.filter(ImageFilter.GaussianBlur(5.0))
        img = Image.alpha_composite(img.convert('RGBA'), bl).convert('RGB')

    # --- crisp eye contours --------------------------------------------------
    d = ImageDraw.Draw(img, 'RGBA')
    for ex, ey in eyes:
        # upper lid crease and lash line sit just above the geometric eyeball
        d.arc((ex - 19, ey - 14, ex + 19, ey + 7), 205, 335, fill=(108, 62, 46, 125), width=2)
        d.arc((ex - 16, ey - 12, ex + 16, ey + 8), 202, 338, fill=(68, 40, 32, 150), width=2)
        d.arc((ex - 15, ey - 9, ex + 15, ey + 9), 22, 158, fill=(128, 78, 60, 68), width=1)
        # inner canthus warmth and outer corner depth
        inward = 1 if ex < mx else -1
        d.ellipse((ex + inward * 15 - 2, ey - 3, ex + inward * 15 + 2, ey + 3), fill=(158, 92, 76, 58))
        d.ellipse((ex - inward * 16 - 2, ey - 2, ex - inward * 16 + 2, ey + 2), fill=(88, 52, 42, 60))
    # faint smile folds from the nose wings toward the mouth corners
    for sign in (-1, 1):
        d.arc((mx + sign * 25 - 15, 178, mx + sign * 25 + 15, 206), 110 if sign > 0 else 250,
              250 if sign > 0 else 30, fill=(122, 74, 56, 42), width=2)

    # --- nostril shadows -----------------------------------------------------
    d.ellipse((mx - 13, 176, mx - 6, 181), fill=(92, 52, 40, 62))
    d.ellipse((mx + 6, 176, mx + 13, 181), fill=(92, 52, 40, 62))

    # --- lips: a soft, closed, natural mouth ---------------------------------
    lip_up = tuple(int(c * 0.86) for c in defn['lip_up'])
    lip_lo = tuple(int(c * 0.96) for c in defn['lip_lo'])
    SS = 4
    x0, y0 = 104, 184
    mw, mh = 72, 44
    mo = Image.new('RGBA', (mw * SS, mh * SS), (0, 0, 0, 0))
    md = ImageDraw.Draw(mo, 'RGBA')

    def M(x, y):
        return ((x - x0) * SS, (y - y0) * SS)

    hw = 17.0
    for sgn in (-1, 1):
        px, py = M(mx + sgn * hw * 0.46, my - 2.2)
        md.ellipse((px - hw * 0.47 * SS, py - 3.1 * SS, px + hw * 0.47 * SS, py + 3.1 * SS), fill=lip_up + (228,))
    px, py = M(mx, my - 2.7)
    md.ellipse((px - hw * 0.38 * SS, py - 3.5 * SS, px + hw * 0.38 * SS, py + 3.5 * SS), fill=lip_up + (232,))
    px, py = M(mx, my + 3.2)
    md.ellipse((px - hw * 0.72 * SS, py - 4.5 * SS, px + hw * 0.72 * SS, py + 4.5 * SS), fill=lip_lo + (236,))
    px, py = M(mx - 2.0, my + 2.7)
    md.ellipse((px - hw * 0.28 * SS, py - 1.55 * SS, px + hw * 0.28 * SS, py + 1.55 * SS), fill=(236, 194, 178, 100))
    # seam with gently lifted corners
    seam = [M(mx - hw, my - 3.1), M(mx - hw * 0.55, my - 0.2), M(mx, my + 1.0),
            M(mx + hw * 0.55, my - 0.2), M(mx + hw, my - 3.1)]
    md.line(seam, fill=(84, 42, 36, 232), width=int(round(1.8 * SS)))
    for sgn in (-1, 1):
        px, py = M(mx + sgn * hw, my - 3.3)
        md.ellipse((px - 1.25 * SS, py - 1.25 * SS, px + 1.25 * SS, py + 1.25 * SS), fill=(80, 40, 34, 190))
    # corner lift lines
    for sgn in (-1, 1):
        md.line([M(mx + sgn * hw * 0.86, my + 4.4), M(mx + sgn * hw * 0.62, my + 7.0)],
                fill=(118, 70, 54, 40), width=int(round(1.0 * SS)))
    mo = mo.resize((mw, mh), Image.LANCZOS)
    img.paste(mo, (x0, y0), mo)

    # --- five o'clock shadow, fine and restrained ----------------------------
    arr = np.asarray(img, dtype=np.float32) / 255.0
    yy, xx = np.mgrid[0:768, 0:768].astype(np.float32)
    mask = np.exp(-((xx - 139.0) / 82.0) ** 2 - ((yy - 240.0) / 50.0) ** 2)
    mask *= np.clip((yy - 192.0) / 22.0, 0.0, 1.0)
    lips = np.exp(-((xx - mx) / 24.0) ** 2 - ((yy - my) / 12.0) ** 2)
    mask *= 1.0 - np.clip(lips * 1.3, 0.0, 1.0)
    stub = np.array([0.23, 0.145, 0.105], np.float32)
    k = (mask * 0.11 * max(0.4, f.get('stubble', 0.16) / 0.16))[..., None]
    arr = arr * (1.0 - k) + stub * k
    img = Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8))
    dots = Image.new('RGBA', img.size, (0, 0, 0, 0))
    dd = ImageDraw.Draw(dots, 'RGBA')
    rng = np.random.default_rng(19)
    for _ in range(int(620 * max(0.5, f.get('stubble', 0.16) / 0.16))):
        u = rng.uniform(0.085, 0.278)
        v = rng.uniform(0.250, 0.330)
        du = (u - 0.181) / 0.092
        dv = (v - 0.292) / 0.045
        if du * du + dv * dv > 1.0 or ((u - 0.181) / 0.030) ** 2 + ((v - 0.266) / 0.017) ** 2 < 1.0:
            continue
        px, py = u * 768.0, v * 768.0
        r = rng.uniform(0.22, 0.48)
        dd.ellipse((px - r, py - r, px + r, py + r), fill=(62, 42, 33, int(rng.integers(9, 22))))
    dots = dots.filter(ImageFilter.GaussianBlur(0.25))
    img = Image.alpha_composite(img.convert('RGBA'), dots).convert('RGB')

    # --- freckles across the nose bridge and upper cheeks --------------------
    d = ImageDraw.Draw(img, 'RGBA')
    rng = np.random.default_rng(7)
    for _ in range(int(f.get('freckles', 16))):
        x = rng.uniform(0.118, 0.250) * 768.0
        y = rng.uniform(0.197, 0.223) * 768.0
        r = rng.uniform(0.35, 0.62)
        d.ellipse((x - r, y - r, x + r, y + r), fill=(112, 70, 50, int(rng.integers(24, 44))))
    return img


def _paint_noah_hair(defn):
    """Brown hair swatch with fine strands running root-to-tip (along v)."""
    n = 256
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    dark = np.array(defn['hair'][0], np.float32)
    light = np.array(defn['hair'][1], np.float32)
    strands = 0.5 + 0.5 * np.sin(xx * 12.0 + np.sin(yy * 0.05) * 1.8)
    fine = 0.5 + 0.5 * np.sin(xx * 24.0 + yy * 0.11)
    broad = _blur(_noise((n, n), 110, 10.0), 2.0)
    t = np.clip(0.20 + 0.46 * strands + 0.18 * fine + 0.24 * (broad - 0.5) + 0.10 * (yy / n), 0.0, 1.0)
    img = dark + (light - dark) * t[..., None]
    img *= (0.88 + 0.20 * np.clip(yy / n, 0.0, 1.0))[..., None]
    height = 0.24 + 0.46 * strands + 0.12 * fine
    return img, height


def _paint_noah_eyes(defn):
    """Clean forward-looking eyes: centred iris, one soft catchlight."""
    S = 256
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    cx = cy = (S - 1) / 2.0
    dx = (xx - cx) / S
    dy = (yy - cy) / S
    r = np.sqrt(dx * dx + dy * dy)
    sclera = np.array(defn.get('sclera', (246, 240, 228)), np.float32)
    inner, outer, ring_col = [np.array(c, np.float32) for c in defn['iris']]
    img = np.zeros((S, S, 3), np.float32)
    img[:] = sclera
    # soft lid shade at the top and warm corners
    shade = 1.0 - 0.16 * np.clip((-dy - 0.06) / 0.22, 0.0, 1.0)
    img *= shade[..., None]
    warm = np.clip((r - 0.31) / 0.16, 0.0, 1.0) * 0.26
    img = img * (1 - warm[..., None]) + np.array([214, 158, 144], np.float32) * warm[..., None]
    ir = 0.225
    t = np.clip((r - 0.082) / (ir - 0.082), 0.0, 1.0)
    iris_col = inner + (outer - inner) * t[..., None]
    ang = np.arctan2(dy, dx)
    iris_col *= (0.93 + 0.07 * np.sin(ang * 26.0 + r * 46.0))[..., None]
    m = np.clip((ir - r) / 0.012, 0.0, 1.0)
    img = img * (1 - m[..., None]) + iris_col * m[..., None]
    ring = np.exp(-((r - ir) / 0.011) ** 2)
    img = img * (1 - ring[..., None]) + ring_col * 0.85 * ring[..., None]
    pr = 0.086
    pm = np.clip((pr - r) / 0.009, 0.0, 1.0)
    img = img * (1 - pm[..., None]) + np.array([16, 10, 8], np.float32) * pm[..., None]
    # one main catchlight and a tiny secondary glint, both inside the iris
    for (hx0, hy0, hr0, amt) in ((-0.074, -0.086, 0.038, 255.0), (0.058, 0.052, 0.012, 170.0)):
        hx = xx - (cx + S * hx0)
        hy = yy - (cy + S * hy0)
        hr = np.sqrt(hx * hx + hy * hy)
        hm = np.clip((S * hr0 - hr) / (S * 0.010), 0.0, 1.0)
        col = np.array([255, 252, 244], np.float32)
        img = img * (1 - hm[..., None]) + col * hm[..., None] * (amt / 255.0) + img * hm[..., None] * (1.0 - amt / 255.0)
    return Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).resize((64, 64), Image.LANCZOS)


def _paint_noah_brows(defn):
    """Warm dark-brown brows with fine directional hairs (not solid black)."""
    h = w = 64
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    strand = 0.5 + 0.5 * np.sin(xx * 1.05 + yy * 0.24)
    fine = 0.5 + 0.5 * np.sin(xx * 0.42 - yy * 0.55)
    col = np.array(defn['brow'], np.float32) * (0.86 + 0.20 * strand + 0.10 * fine)[..., None]
    col *= (1.02 - 0.14 * np.clip(yy / h, 0, 1))[..., None]
    return col


def _paint_hair_p2(defn):
    """Hair swatch with directional strand flow rather than pixel noise."""
    n = 256
    u, v, xx, yy = _grid(n)
    dark = np.array(defn['hair'][0], np.float32)
    light = np.array(defn['hair'][1], np.float32)
    flow = 0.5 + 0.5 * np.sin(xx * 2.3 + np.sin(yy * 0.045) * 2.0)
    fine = 0.5 + 0.5 * np.sin(xx * 5.4 + yy * 0.08)
    broad = _blur(_noise((n, n), 110, 9.0), 2.0)
    t = np.clip(0.22 + 0.36 * flow + 0.22 * fine + 0.25 * (broad - 0.5) + 0.15 * v, 0, 1)
    img = dark + (light - dark) * t[..., None]
    # darker roots, lighter tips
    img *= (0.82 + 0.22 * np.clip(v, 0, 1))[..., None]
    height = 0.26 + 0.44 * flow + 0.10 * fine
    return img, height


def _put_region_p2(base, normal, region, rgb, height=None, strength=1.0):
    x0, y0, x1, y1 = P2_REGIONS[region]
    w, h = x1 - x0, y1 - y0
    im = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).resize((w, h), Image.LANCZOS)
    base.paste(im, (x0, y0))
    if height is not None:
        nrm = _normal_from_height(height, strength)
        normal.paste(Image.fromarray(nrm).resize((w, h), Image.LANCZOS), (x0, y0))
    else:
        normal.paste(Image.new('RGB', (w, h), (128, 128, 255)), (x0, y0))


def build_phase2_atlas(char, save_preview=None):
    defn = P2_DEFS[char]
    base = Image.new('RGB', (W, H), (28, 30, 36))
    normal = Image.new('RGB', (W, H), (128, 128, 255))

    # Quaternius face/hand block, repainted with the flyer's face design.
    body = _paint_noah_body(defn) if char == 'noah' else _paint_body(defn)
    base.paste(body, (0, 0))
    qn = Image.open(os.path.join(QDIR, 'T_Superhero_Male_Normal.png')).convert('RGB').resize((768, 768), Image.LANCZOS)
    qa = np.asarray(qn, dtype=np.float32)
    qa = qa * 0.40 + np.array([128, 128, 255], np.float32) * 0.60
    normal.paste(Image.fromarray(np.clip(qa, 0, 255).astype(np.uint8)), (0, 0))

    strengths = {
        'hoodie': 0.36, 'denim': 0.32, 'leather': 0.50, 'leather2': 0.46,
        'shoe': 0.48, 'sole': 0.44, 'rib': 0.50, 'metal': 0.28, 'tank': 0.24,
        'skin': 0.10, 'steel': 0.26, 'gold': 0.22, 'ear': 0.12, 'bowtie': 0.40,
    }
    for i, name in enumerate(('hoodie', 'denim', 'leather', 'leather2', 'shoe', 'sole', 'rib',
                              'metal', 'tank', 'skin', 'steel', 'gold', 'ear', 'bowtie')):
        rgb, height = _fabric_p2(defn, name, seed=300 + i * 13)
        _put_region_p2(base, normal, name, rgb, height, strengths.get(name, 0.35))

    if char == 'noah':
        rgb, height = _paint_noah_hair(defn)
    elif defn.get('patterns', {}).get('hair') == 'hair_crest':
        rgb, height = _fabric_p2(defn, 'hair', seed=511)
    else:
        rgb, height = _paint_hair_p2(defn)
    _put_region_p2(base, normal, 'hair', rgb, height, 0.46)

    # Eyes, brows and dark frame sub-rect.
    eyes = _paint_noah_eyes(defn) if char == 'noah' else _paint_eyes(defn)
    x0, y0, x1, y1 = BASE_REGIONS['eyes']
    base.paste(eyes, (x0, y0))
    normal.paste(Image.new('RGB', (x1 - x0, y1 - y0), (128, 128, 255)), (x0, y0))
    bx0, by0, bx1, by1 = BROW_RECT
    brows = _paint_noah_brows(defn) if char == 'noah' else _paint_brows(defn)
    base.paste(Image.fromarray(np.clip(brows, 0, 255).astype(np.uint8)), (bx0, by0))
    normal.paste(Image.new('RGB', (bx1 - bx0, by1 - by0), (128, 128, 255)), (bx0, by0))
    fx0, fy0, fx1, fy1 = P2_REGIONS['frame']
    frame = np.zeros((fy1 - fy0, fx1 - fx0, 3), np.float32)
    frame[:] = defn['colors'].get('frame', (34, 36, 42))
    frame *= (0.86 + 0.22 * _noise((fy1 - fy0, fx1 - fx0), 151, 2.0))[..., None]
    base.paste(Image.fromarray(np.clip(frame, 0, 255).astype(np.uint8)), (fx0, fy0))
    normal.paste(Image.new('RGB', (fx1 - fx0, fy1 - fy0), (128, 128, 255)), (fx0, fy0))

    # Stubble sub-rect for shaved scalps.
    sx0, sy0, sx1, sy1 = STUBBLE_RECT
    hc = np.array(defn['hair'][0], np.float32)
    stub = np.zeros((sy1 - sy0, sx1 - sx0, 3), np.float32)
    stub[:] = hc * 0.52 + np.array([84, 72, 64], np.float32) * 0.48
    rng = np.random.default_rng(141)
    spec = rng.random((sy1 - sy0, sx1 - sx0))
    stub *= (0.82 + 0.26 * spec)[..., None]
    base.paste(Image.fromarray(np.clip(stub, 0, 255).astype(np.uint8)), (sx0, sy0))
    normal.paste(Image.new('RGB', (sx1 - sx0, sy1 - sy0), (128, 128, 255)), (sx0, sy0))

    if save_preview:
        os.makedirs(os.path.dirname(save_preview), exist_ok=True)
        base.save(save_preview)
        normal.save(save_preview.replace('.png', '-normal.png'))
    b = io.BytesIO()
    base.save(b, 'PNG', optimize=True)
    base_bytes = b.getvalue()
    b = io.BytesIO()
    normal.save(b, 'PNG', optimize=True)
    normal_bytes = b.getvalue()
    return base_bytes, normal_bytes
