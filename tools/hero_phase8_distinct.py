"""Phase 8 — Hero, vigilante, rider and legendary machine.

Four existing roster flyers keep their identities, outfits, ids, price and
rarity while getting approved model detail and helper-bone props for their
authored performances:
  * emerald-ace   — sewn tunic hem, crest, cap folds, back harness, sword+shield helpers
  * midnight-mercy — layered dark coat, sculpted lapels, lagging coat tails, wristwatch
  * throttle      — opaque full-face helmet thickness, visor latch, worn knees, stripes
  * chrome-reaper — worn plates vs exposed machinery, hinges, nested pistons,
                    recessed glowing eye lights and a showcase-only OUCH crate
"""
import numpy as np
from hero_mesh import (
    PELVIS, TORSO, HEAD, ARM_UL, ARM_LL, ARM_UR, ARM_LR,
    THIGH_L, SHIN_L, THIGH_R, SHIN_R, blend,
)
from hero_v2_atlas import uv
from hero_v2_parts import (
    loft, ellipsoid_custom, tube, panel, box, disc, ring_tube, spike,
    w_torso_y, w_leg_y, w_arm_y, w_shoulder, w_neck_y,
)
from hero_v2_roster_human_parts import *  # noqa: F401,F403
from hero_v2_roster_human_parts import _hand_w, _skin_uvf, _foot_w, _head_w, _leg_w
from hero_v2_roster_outfits import _cuff, _elliptical_band, _thigh_band
from hero_phase6_everyday import add_hand6
from hero_v2_roster_custom_parts import build_throttle, build_chrome_reaper


def _tag_all(m, v0, helper, weight=1.0):
    if m.tags is not None:
        m.tag(v0, len(m.pos), helper, weight)


# ================================================================== EMERALD ACE
def add_sword_shield8(m, cfg):
    """Retained round green shield and back sword, each tagged to its own helper."""
    tc = cfg['torso_xz']
    w = w_torso_y(0.26)
    cy, cz = 0.262, -0.160 * tc
    cx = 0.030
    v0 = len(m.pos)
    # round green shield with thick gold rim, boss and chevron
    disc(m, (cx, cy, cz - 0.026), 0.178, 'hoodie', w, seg=24, axis='z')
    disc(m, (cx, cy, cz - 0.032), 0.178, 'hoodie', w, seg=24, axis='z')
    ring_tube(m, (cx, cy, cz - 0.030), 0.178, 0.014, 'metal', w, axis='z', seg=24, tube_seg=6)
    ellipsoid_custom(m, (cx, cy, cz - 0.050), (0.048, 0.048, 0.030), 'metal', w, lat_seg=5, lon_seg=12)
    for side in (1, -1):
        tube(m, [(cx + side * 0.100, cy + 0.046, cz - 0.046), (cx + side * 0.054, cy - 0.054, cz - 0.044),
                 (cx, cy - 0.018, cz - 0.046)], [0.012, 0.012, 0.012], 'rib', w, seg=5, cap=True)
    # two leather straps visibly lash the shield to the harness
    for sy in (cy + 0.095, cy - 0.085):
        box(m, (cx, sy, cz - 0.044), (0.160, 0.028, 0.022), 'leather', w)
    _tag_all(m, v0, 'shield')

    v1 = len(m.pos)
    # sword diagonally across the back, hilt above the right shoulder
    hx0, hy0, hz0 = -0.125, 0.495, -0.148 * tc
    tx0, ty0, tz0 = 0.120, -0.060, -0.145 * tc
    tube(m, [(hx0, hy0, hz0), ((hx0 + tx0) / 2, (hy0 + ty0) / 2, (hz0 + tz0) / 2), (tx0, ty0, tz0)],
         [0.024, 0.022, 0.006], 'metal', w, seg=6, cap=True, outward=(0, 0, -1))
    gx, gy, gz = hx0 + (tx0 - hx0) * 0.10, hy0 + (ty0 - hy0) * 0.10, hz0 - 0.010
    tube(m, [(gx - 0.060, gy - 0.020, gz), (gx + 0.060, gy + 0.020, gz)], 0.012, 'rib', w, seg=6, cap=True)
    tube(m, [(hx0 - 0.020, hy0 + 0.035, gz), (hx0 + 0.020, hy0 - 0.025, gz)], 0.014, 'leather', w, seg=6, cap=True)
    ellipsoid_custom(m, (hx0 - 0.022, hy0 + 0.040, gz), (0.020, 0.020, 0.020), 'metal', w, lat_seg=4, lon_seg=8)
    _tag_all(m, v1, 'sword')


def add_hero_cap8(m, cfg):
    """Retained cap plus folded crown seams and stitched patches."""
    add_hero_cap(m, cfg)
    w = _head_w()
    # soft crown folds radiating from the button
    for ang in (-0.55, 0.0, 0.55):
        sx = np.sin(ang)
        cz = np.cos(ang)
        tube(m, [(sx * 0.058, 0.872, -0.010 + cz * 0.060),
                 (sx * 0.088, 0.840, -0.008 + cz * 0.098),
                 (sx * 0.094, 0.794, -0.008 + cz * 0.106)],
             0.008, 'hoodie', w, seg=6, cap=True, outward=(sx, 0.5, cz))
    # stitched panel seam lines
    for sx in (-0.046, 0.046):
        box(m, (sx, 0.858, 0.072), (0.010, 0.004, 0.030), 'rib', w)
    # small sewn leaf patch on the crown side
    panel(m, [(0.076, 0.808, 0.044), (0.094, 0.816, 0.022), (0.090, 0.800, 0.004), (0.072, 0.798, 0.026)],
          'tank', w, double=True)
    panel(m, [(0.078, 0.808, 0.036), (0.090, 0.811, 0.022), (0.086, 0.803, 0.014), (0.076, 0.802, 0.026)], 'hoodie', w, double=True)


def build_emerald_ace8(m, cfg):
    tc = cfg['torso_xz']
    add_neck(m, cfg)
    # cream undershirt visible at the V-neck
    rings = [
        {'y': 0.390, 'rx': 0.120 * tc, 'rz': 0.106 * tc, 'cz': -0.010, 'w': w_torso_y(0.39)},
        {'y': 0.450, 'rx': 0.110 * tc, 'rz': 0.100 * tc, 'cz': -0.006, 'w': w_torso_y(0.45)},
        {'y': 0.500, 'rx': 0.080 * tc, 'rz': 0.080 * tc, 'cz': -0.004, 'w': w_torso_y(0.50)},
    ]
    loft(m, rings, 14, 'tank', weights=None, uv_fn=lambda u, v, r, i: uv('tank', u, v))
    # green tunic with a flared hem to mid-thigh
    add_torso_shell(m, cfg, region='hoodie', hem=0.000, seg=18)
    add_skirt_shell(m, cfg, region='hoodie', top_y=0.090, hem=-0.180, flare=0.070, seg=20)
    # gold hem trim and a distinct sewn stitch row just above it
    _elliptical_band(m, cfg, -0.186, -0.168, 0.268 * tc, 0.208 * tc, 'rib',
                     blend((PELVIS, 0.6), (TORSO, 0.4)), seg=20)
    for k in range(22):
        a = (k / 22.0) * np.pi * 2.0
        x = np.sin(a) * 0.276 * tc
        z = -0.016 + np.cos(a) * 0.214 * tc
        if np.cos(a) < -0.35:
            continue
        box(m, (x, -0.158, z), (0.016, 0.007, 0.010), 'frame',
            blend((PELVIS, 0.6), (TORSO, 0.4)))
    # V-neck gold trim
    for side in (1, -1):
        tube(m, [(side * 0.060 * tc, 0.486, 0.086 * tc), (side * 0.032 * tc, 0.425, 0.136 * tc),
                 (0.0, 0.362, 0.145 * tc)], 0.006, 'rib', w_torso_y(0.43), seg=6, cap=True, outward=(0, 0, 1))
        add_sleeve(m, side, cfg, region='tank', kind='long', extra=0.002, cap=True)
        _cuff(m, cfg, side, region='rib', y=-0.080, r=0.048, tube_r=0.011)
    add_belt(m, cfg, region='leather', y=0.070)
    box(m, (0.155 * tc, 0.045, 0.085), (0.066, 0.090, 0.052), 'leather', blend((PELVIS, 0.7), (TORSO, 0.3)))
    box(m, (0.155 * tc, 0.084, 0.114), (0.070, 0.020, 0.022), 'rib', blend((PELVIS, 0.7), (TORSO, 0.3)))
    # original crest: gold-bordered shield, cream field and an emerald diamond
    wc = w_torso_y(0.345)
    cz0 = 0.148 * tc + 0.004
    panel(m, [(-0.056 * tc, 0.404, cz0), (-0.140 * tc, 0.394, cz0 - 0.004),
              (-0.132 * tc, 0.330, cz0 - 0.002), (-0.098 * tc, 0.278, cz0),
              (-0.064 * tc, 0.330, cz0)], 'rib', wc, double=True)
    panel(m, [(-0.063 * tc, 0.396, cz0 + 0.004), (-0.133 * tc, 0.388, cz0),
              (-0.126 * tc, 0.333, cz0 + 0.002), (-0.098 * tc, 0.290, cz0 + 0.004),
              (-0.070 * tc, 0.333, cz0 + 0.004)], 'tank', wc, double=True)
    panel(m, [(-0.098 * tc, 0.386, cz0 + 0.010), (-0.068 * tc, 0.346, cz0 + 0.010),
              (-0.098 * tc, 0.306, cz0 + 0.010), (-0.128 * tc, 0.346, cz0 + 0.010)],
          'hoodie', wc, double=True)
    # secure crossed back straps over the tunic, anchored at the shoulders
    wt = w_torso_y(0.31)
    for side in (1, -1):
        pts = [(side * 0.126 * tc, 0.468, -0.070), (side * 0.100 * tc, 0.430, -0.116 * tc),
               (side * 0.060 * tc, 0.330, -0.150 * tc), (-side * 0.040 * tc, 0.200, -0.142 * tc),
               (-side * 0.124 * tc, 0.086, -0.110 * tc)]
        tube(m, pts, 0.016, 'leather', [w_torso_y(0.46), w_torso_y(0.43), wt, wt,
             blend((PELVIS, 0.6), (TORSO, 0.4))], seg=8, cap=True, outward=(0, 0, -1))
        box(m, (side * 0.126 * tc, 0.470, -0.070), (0.046, 0.022, 0.034), 'leather', w_torso_y(0.47))
    # central harness O-ring on the back
    ring_tube(m, (0.0, 0.300, -0.156 * tc), 0.032, 0.008, 'metal', wt, axis='z', seg=16, tube_seg=5)
    add_pelvis_piece(m, cfg, region='denim', style='pants', waist=0.070)
    for side in (1, -1):
        add_leg_tube(m, side, cfg, region='denim', style='pants')
        add_shoe(m, side, cfg, style='tall_boots')
        _thigh_band(m, cfg, side, -0.432, region='rib', r=0.078, tube_r=0.011)
    add_ears_pointed(m, cfg)
    add_sword_shield8(m, cfg)
    add_hair(m, cfg, 'hero')
    add_hero_cap8(m, cfg)
    add_hand6(m, 1, 'relaxed')
    add_hand6(m, -1, 'relaxed')
    return {'head', 'head_side', 'nose'}


# ================================================================== MIDNIGHT MERCY
def add_coat_tail8(m, cfg, side):
    """One long back coat tail on its own helper, layered outer/inner cloth."""
    sx = side
    helper = 'coatL' if side > 0 else 'coatR'
    v0 = len(m.pos)
    w = blend((PELVIS, 0.55), (TORSO, 0.45))
    zc = -0.102
    # continuous outer cloth: upper and lower overlapping panels to the hem
    box(m, (sx * 0.074, -0.090, zc - 0.008), (0.132, 0.310, 0.024), 'hoodie', w)
    box(m, (sx * 0.090, -0.335, zc - 0.038), (0.142, 0.310, 0.024), 'hoodie', w)
    # cool silk inner facing peeking at the inner edge
    box(m, (sx * 0.058, -0.100, zc + 0.010), (0.086, 0.290, 0.010), 'rib', w)
    box(m, (sx * 0.072, -0.340, zc - 0.022), (0.094, 0.286, 0.010), 'rib', w)
    # restrained cool edge piping down the outer edge and a small weighted hem
    box(m, (sx * 0.141, -0.096, zc - 0.018), (0.009, 0.300, 0.012), 'metal', w)
    box(m, (sx * 0.160, -0.335, zc - 0.048), (0.009, 0.300, 0.012), 'metal', w)
    box(m, (sx * 0.090, -0.488, zc - 0.038), (0.132, 0.024, 0.028), 'frame', w)
    # long soft drape crease along the tail
    tube(m, [(sx * 0.060, 0.040, zc + 0.004), (sx * 0.070, -0.220, zc - 0.024),
             (sx * 0.092, -0.450, zc - 0.050)], 0.005, 'rib', w, seg=5, cap=True)
    _tag_all(m, v0, helper)

def add_glove_hand8(m, side):
    """Dark fitted glove shell over the relaxed hand, fingers follow finger helpers."""
    cx = side * 0.247
    w = _hand_w(side)
    v0 = len(m.pos)
    # wrist cuff and palm
    ellipsoid_custom(m, (cx, -0.196, 0.006), (0.040, 0.050, 0.030), 'leather', w, lat_seg=6, lon_seg=12)
    ellipsoid_custom(m, (cx, -0.230, 0.010), (0.031, 0.022, 0.028), 'leather', w, lat_seg=4, lon_seg=8)
    _tag_all(m, v0, 'wrist' + ('L' if side > 0 else 'R'))
    v1 = len(m.pos)
    specs = [
        ('index', 0.030, 0.072, 0.0125), ('middle', 0.010, 0.078, 0.0130),
        ('ring', -0.010, 0.073, 0.0125), ('little', -0.029, 0.060, 0.0115),
    ]
    for name, dz, length, r in specs:
        z = 0.006 + dz
        pts = [(cx, -0.218, z), (cx + side * 0.002, -0.218 - length * 0.45, z + 0.004),
               (cx + side * 0.004, -0.218 - length * 0.82, z + 0.010),
               (cx + side * 0.005, -0.218 - length, z + 0.003)]
        tube(m, pts, [r, r * 0.95, r * 0.86, r * 0.66], 'leather', w, seg=6, cap=True)
        _tag_all(m, v1, name + ('L' if side > 0 else 'R'))
        v1 = len(m.pos)
    tube(m, [(cx - side * 0.028, -0.176, 0.028), (cx - side * 0.036, -0.198, 0.043),
             (cx - side * 0.036, -0.224, 0.048), (cx - side * 0.030, -0.242, 0.043)],
         [0.0140, 0.0130, 0.0115, 0.0090], 'leather', w, seg=6, cap=True)
    _tag_all(m, v1, 'thumb' + ('L' if side > 0 else 'R'))
    # cool silver cuff edge
    ring_tube(m, (cx, -0.168, 0.004), 0.040, 0.005, 'metal', w, axis='y', seg=12, tube_seg=4)


def add_watch8(m, cfg):
    """Small midnight wristwatch on the left wrist, on its own helper."""
    v0 = len(m.pos)
    w = [(ARM_LL, 1.0)]
    ring_tube(m, (0.250, -0.086, 0.0), 0.046, 0.010, 'leather', w, axis='y', seg=14, tube_seg=5)
    # case projects to the outer/front side of the wrist
    disc(m, (0.288, -0.086, 0.018), 0.023, 'metal', w, seg=16, axis='x')
    disc(m, (0.291, -0.086, 0.018), 0.018, 'frame', w, seg=14, axis='x')
    disc(m, (0.293, -0.086, 0.018), 0.014, 'tank', w, seg=14, axis='x')
    # tiny hour ticks and hands set at midnight
    for a in (0.0, np.pi * 0.5, np.pi, np.pi * 1.5):
        box(m, (0.306, -0.086 + np.sin(a) * 0.010, 0.018 + np.cos(a) * 0.010),
            (0.003, 0.003, 0.003), 'frame', w)
    box(m, (0.308, -0.086, 0.018), (0.003, 0.014, 0.003), 'frame', w)  # both hands up = midnight
    box(m, (0.3085, -0.086, 0.018), (0.003, 0.009, 0.004), 'frame', w)
    ellipsoid_custom(m, (0.299, -0.086, 0.018), (0.004, 0.004, 0.004), 'frame', w, lat_seg=4, lon_seg=6)
    _tag_all(m, v0, 'watch')


def add_lapel8(m, cfg, side):
    """Sculpted folded lapel with a raised cool edge and notch."""
    tc = cfg['torso_xz']
    w = w_torso_y(0.41)
    zf = 0.142 * tc
    # outer fold running from the collar down to the button
    panel(m, [(side * 0.040 * tc, 0.478, zf - 0.006), (side * 0.116 * tc, 0.462, zf - 0.040),
              (side * 0.150 * tc, 0.402, zf - 0.032), (side * 0.092 * tc, 0.292, zf + 0.006),
              (side * 0.040 * tc, 0.348, zf + 0.004)], 'rib', w, double=True)
    # inner lapel face
    panel(m, [(side * 0.046 * tc, 0.468, zf + 0.002), (side * 0.110 * tc, 0.452, zf - 0.032),
              (side * 0.126 * tc, 0.405, zf - 0.024), (side * 0.086 * tc, 0.312, zf + 0.012),
              (side * 0.048 * tc, 0.352, zf + 0.010)], 'tank', w, double=True)
    # raised edge piping along the lapel perimeter
    tube(m, [(side * 0.044 * tc, 0.470, zf + 0.002), (side * 0.112 * tc, 0.454, zf - 0.032),
             (side * 0.126 * tc, 0.405, zf - 0.024), (side * 0.088 * tc, 0.312, zf + 0.012)],
         0.006, 'metal', w, seg=5, cap=True, outward=(0, 0, 1))
    # notch cut line at the collar fold
    tube(m, [(side * 0.082 * tc, 0.438, zf - 0.006), (side * 0.118 * tc, 0.418, zf - 0.024)],
         0.004, 'frame', w, seg=5, cap=True, outward=(0, 0, 1))


def build_midnight_mercy8(m, cfg):
    tc = cfg['torso_xz']
    add_neck(m, cfg)
    # dark inner top, separate value from the coat
    add_torso_shell(m, cfg, region='tank', hem=0.055, seg=16)
    # fitted long coat, open front so the dark inner layer reads
    add_torso_shell(m, cfg, region='hoodie', hem=0.010, gap=0.30, seg=18, inner_region='rib')
    # short front/side coat skirt (tails are separate helpers at the back)
    for side in (1, -1):
        panel(m, [(side * 0.030 * tc, 0.050, 0.136 * tc), (side * 0.186 * tc, 0.040, 0.104 * tc),
                  (side * 0.236 * tc, -0.180, 0.064 * tc), (side * 0.190 * tc, -0.310, 0.030),
                  (side * 0.052 * tc, -0.300, 0.126 * tc)], 'hoodie',
              blend((PELVIS, 0.75), (TORSO, 0.25)), double=True)
        panel(m, [(side * 0.050 * tc, 0.030, 0.128 * tc), (side * 0.160 * tc, 0.020, 0.098 * tc),
                  (side * 0.190 * tc, -0.290, 0.022), (side * 0.064 * tc, -0.296, 0.120 * tc)],
              'rib', blend((PELVIS, 0.75), (TORSO, 0.25)), double=True)
    add_coat_tail8(m, cfg, 1)
    add_coat_tail8(m, cfg, -1)
    # layered collar framing the neck
    for side in (1, -1):
        pts = [(side * 0.050 * tc, 0.480, 0.060), (side * 0.085 * tc, 0.545, 0.020),
               (side * 0.095 * tc, 0.600, -0.020)]
        tube(m, pts, [0.036, 0.040, 0.030], 'hoodie', blend((TORSO, 0.5), (HEAD, 0.5)), seg=8, cap=True,
             outward=(side, 0, 0))
        add_lapel8(m, cfg, side)
    for side in (1, -1):
        add_sleeve(m, side, cfg, region='hoodie', kind='long', extra=0.010, cap=True)
        _cuff(m, cfg, side, region='rib', y=-0.080, r=0.048, tube_r=0.012)
        # restrained cool edge seam down the front opening
        tube(m, [(side * 0.070 * tc, 0.455, 0.122 * tc), (side * 0.090 * tc, 0.250, 0.142 * tc),
                 (side * 0.108 * tc, 0.080, 0.134 * tc), (side * 0.154 * tc, -0.250, 0.118 * tc)],
             0.007, 'metal', w_torso_y(0.25), seg=5, cap=True, outward=(0, 0, 1))
        # three cool silver buttons on the coat front
        for by in (0.360, 0.275, 0.190):
            ellipsoid_custom(m, (side * 0.074 * tc, by, 0.145 * tc), (0.011, 0.011, 0.008), 'metal',
                             w_torso_y(by), lat_seg=4, lon_seg=8)
    add_belt(m, cfg, region='frame', y=0.068, buckle='metal')
    for side in (1, -1):
        add_leg_tube(m, side, cfg, region='denim', style='leggings')
        add_shoe(m, side, cfg, style='tall_boots')
        _thigh_band(m, cfg, side, -0.432, region='frame', r=0.072, tube_r=0.009)
    add_choker(m, cfg)
    add_hair(m, cfg, 'long')
    add_watch8(m, cfg)
    add_hand6(m, 1, 'relaxed')
    add_hand6(m, -1, 'relaxed')
    add_glove_hand8(m, 1)
    add_glove_hand8(m, -1)
    return {'head', 'head_side', 'nose'}


# ================================================================== THROTTLE
def add_helmet_detail8(m, cfg):
    hcy, hcz = 0.665, 0.010
    # fully opaque dark liner behind the shell so no face or background shows
    ellipsoid_custom(m, (0.0, 0.668, 0.006), (0.123, 0.146, 0.140), 'frame', _head_w(), lat_seg=12, lon_seg=22)
    # fitted opaque smoked visor filling the eyeport cleanly
    ellipsoid_custom(m, (0.0, 0.665, 0.010), (0.138, 0.158, 0.158), 'frame', _head_w(),
                     lat_seg=14, lon_seg=26, lat_range=(-0.36, 0.52), lon_range=(-1.02, 1.02))
    # thick shell lip around the eyeport, outside the dark gasket
    rim = []
    for a in np.linspace(-0.98, 0.98, 13):
        rim.append((np.sin(a) * 0.139, hcy + 0.022 + 0.076, hcz + 0.004 + np.cos(a) * 0.155))
    for a in np.linspace(0.98, -0.98, 13):
        rim.append((np.sin(a) * 0.135, hcy + 0.022 - 0.080, hcz + 0.004 + np.cos(a) * 0.151))
    tube(m, rim, 0.011, 'hoodie', _head_w(), seg=7, closed=True, cap=True)
    # inner visor thickness / second pane edge behind the smoked visor
    inner = []
    for a in np.linspace(-0.86, 0.86, 11):
        inner.append((np.sin(a) * 0.123, hcy + 0.020 + 0.064, hcz + 0.002 + np.cos(a) * 0.140))
    for a in np.linspace(0.86, -0.86, 11):
        inner.append((np.sin(a) * 0.120, hcy + 0.020 - 0.066, hcz + 0.002 + np.cos(a) * 0.137))
    tube(m, inner, 0.005, 'frame', _head_w(), seg=6, closed=True, cap=False)
    # visor latch button on the right temple edge, on its own helper
    v0 = len(m.pos)
    box(m, (-0.088, 0.602, 0.132), (0.036, 0.026, 0.022), 'metal', _head_w())
    box(m, (-0.088, 0.606, 0.146), (0.022, 0.016, 0.010), 'rib', _head_w())
    ellipsoid_custom(m, (-0.088, 0.606, 0.153), (0.008, 0.007, 0.005), 'frame', _head_w(), lat_seg=4, lon_seg=6)
    _tag_all(m, v0, 'latch')
    # shell fixing screws and forehead ridge for close-up depth
    for sx in (-0.060, 0.060):
        ellipsoid_custom(m, (sx, 0.752, 0.136), (0.010, 0.010, 0.006), 'metal', _head_w(), lat_seg=4, lon_seg=8)
    for side in (1, -1):
        box(m, (side * 0.126, 0.706, 0.066), (0.014, 0.040, 0.030), 'frame', _head_w())
        box(m, (side * 0.128, 0.706, 0.082), (0.010, 0.026, 0.010), 'rib', _head_w())


def add_knee_wear8(m, cfg, side):
    ky = -0.480
    w = w_leg_y(ky, side)
    cx = side * 0.108
    # scuffed darker pad panel and two pale abrasion scratches
    ellipsoid_custom(m, (cx, ky, 0.106), (0.048, 0.048, 0.014), 'denim', w, lat_seg=6, lon_seg=12)
    for k, (dx, dy, ln) in enumerate(((-0.014, 0.016, 0.030), (0.012, -0.010, 0.024))):
        tube(m, [(cx + dx - ln * 0.5, ky + dy - 0.006, 0.122), (cx + dx + ln * 0.5, ky + dy + 0.010, 0.120)],
             0.004, 'rib', w, seg=5, cap=True, outward=(0, 0, 1))


def add_throttle_stripes8(m, cfg):
    lc = cfg['leg_xz']
    tc = cfg['torso_xz']
    # twin white racing stripes down the outer legs and over the shoulders
    for side in (1, -1):
        for k in range(4):
            y = -0.170 - k * 0.120
            tube(m, [(side * (0.166 + 0.002 * k) * lc, y, 0.060), (side * (0.162 + 0.002 * k) * lc, y - 0.105, 0.062)],
                 0.012, 'rib', w_leg_y(y, side), seg=6, cap=True, outward=(side, 0, 0.3))
        tube(m, [(side * 0.176 * tc, 0.444, 0.032), (side * 0.216, 0.430, 0.044), (side * 0.238, 0.360, 0.048)],
             0.011, 'rib', w_arm_y(0.39, side), seg=6, cap=True, outward=(side, 0, 0.4))
    # white chest stripe bands across the orange torso
    for bx in (-0.028, 0.028):
        tube(m, [(bx, 0.468, 0.116), (bx, 0.330, 0.160), (bx, 0.180, 0.154), (bx, 0.030, 0.138)],
             0.012, 'rib', w_torso_y(0.26), seg=6, cap=True, outward=(0, 0, 1))


def build_throttle8(m, cfg):
    build_throttle(m, cfg)
    add_helmet_detail8(m, cfg)
    # clean chin-bar accent in front of the dark chin bowl
    box(m, (0.0, 0.556, 0.184), (0.108, 0.032, 0.014), 'hoodie', _head_w())
    for sx in (-0.032, 0.032):
        box(m, (sx, 0.556, 0.192), (0.020, 0.009, 0.004), 'rib', _head_w())
    add_throttle_stripes8(m, cfg)
    for side in (1, -1):
        add_knee_wear8(m, cfg, side)
        # white knuckle strips on the black gloves
        for i in range(4):
            dx = (i - 1.5) * 0.024
            box(m, (side * 0.250 + dx, -0.318, 0.045), (0.016, 0.020, 0.014), 'rib', _hand_w(side))
    return set()


# ================================================================== CHROME REAPER
def add_crate8(m, cfg):
    """Small marked OUCH crate sitting on the floor in front; hidden except during the clip."""
    v0 = len(m.pos)
    cx, cy, cz = 0.0, -0.822, 0.455
    W, Ht, D = 0.360, 0.276, 0.280
    w = [(PELVIS, 1.0)]
    # wooden body with separate slats
    box(m, (cx, cy, cz), (W, Ht, D), 'leather', w)
    for k in range(3):
        yy = cy - Ht * 0.5 + 0.050 + k * 0.088
        box(m, (cx, yy, cz + D * 0.5 + 0.004), (W * 0.94, 0.062, 0.014), 'hoodie', w)
        box(m, (cx, yy, cz - D * 0.5 - 0.004), (W * 0.94, 0.062, 0.014), 'hoodie', w)
    # metal corner brackets and top/bottom bands
    for sx in (-1, 1):
        for sz in (-1, 1):
            box(m, (cx + sx * (W * 0.5 - 0.010), cy, cz + sz * (D * 0.5 - 0.004)),
                (0.032, Ht + 0.018, 0.030), 'metal', w)
            box(m, (cx + sx * (W * 0.5 + 0.014), cy + 0.030, cz), (0.022, 0.036, 0.070), 'frame', w)
    for yy in (cy + Ht * 0.5 - 0.020, cy - Ht * 0.5 + 0.020):
        box(m, (cx, yy, cz), (W + 0.022, 0.034, D + 0.022), 'metal', w)
    # pale stencil plate on the front with blocky OUCH letters
    plate_z = cz + D * 0.5 + 0.018
    box(m, (cx, cy + 0.010, plate_z), (0.232, 0.112, 0.012), 'tank', w)
    box(m, (cx, cy + 0.010, plate_z + 0.007), (0.216, 0.096, 0.006), 'frame', w)
    # O U C H drawn in chunky cream bars on the dark label
    lz = plate_z + 0.012
    ly = cy + 0.010
    def bar(x, y, bw, bh):
        box(m, (x, y, lz), (bw, bh, 0.006), 'tank', w)
    bar(-0.082, ly + 0.030, 0.034, 0.010); bar(-0.082, ly - 0.030, 0.034, 0.010)
    bar(-0.095, ly, 0.010, 0.070); bar(-0.069, ly, 0.010, 0.070)
    bar(-0.028, ly + 0.030, 0.034, 0.010); bar(-0.042, ly, 0.010, 0.060); bar(-0.014, ly, 0.010, 0.060)
    bar(-0.042, ly - 0.030, 0.034, 0.010)
    bar(0.020, ly, 0.034, 0.010); bar(0.020, ly + 0.028, 0.010, 0.066); bar(0.020, ly - 0.028, 0.010, 0.066)
    bar(0.068, ly + 0.028, 0.010, 0.066); bar(0.068, ly - 0.028, 0.010, 0.066)
    bar(0.054, ly, 0.028, 0.010)
    # hazard chevrons on the sides
    for sx in (-1, 1):
        for k in range(3):
            box(m, (cx + sx * (W * 0.5 + 0.010), cy - 0.060 + k * 0.060, cz), (0.010, 0.022, 0.120), 'rib', w)
    _tag_all(m, v0, 'crate')


def add_reaper_machinery8(m, cfg):
    # recessed eye lights on their own helper covers (hidden until ignition)
    for side, helper in ((1, 'eyeL'), (-1, 'eyeR')):
        ex, ey, ez = side * 0.040, 0.668, 0.108
        # deep bezel hood around each recess
        ellipsoid_custom(m, (ex, ey, ez - 0.020), (0.036, 0.036, 0.016), 'frame', [(HEAD, 1.0)], lat_seg=8, lon_seg=14)
        ring_tube(m, (ex, ey, ez + 0.004), 0.031, 0.008, 'metal', [(HEAD, 1.0)], axis='z', seg=18, tube_seg=6)
        ring_tube(m, (ex, ey, ez + 0.010), 0.027, 0.005, 'leather', [(HEAD, 1.0)], axis='z', seg=18, tube_seg=5)
        v0 = len(m.pos)
        disc(m, (ex, ey, ez + 0.016), 0.022, 'eyes', [(HEAD, 1.0)], seg=18, axis='z')
        ring_tube(m, (ex, ey, ez + 0.019), 0.023, 0.004, 'metal', [(HEAD, 1.0)], axis='z', seg=16, tube_seg=4)
        _tag_all(m, v0, helper)
    # center brow sensor cover
    v0 = len(m.pos)
    ellipsoid_custom(m, (0.0, 0.690, 0.116), (0.023, 0.018, 0.012), 'frame', [(HEAD, 1.0)], lat_seg=6, lon_seg=10)
    disc(m, (0.0, 0.690, 0.132), 0.011, 'eyes', [(HEAD, 1.0)], seg=12, axis='z')
    _tag_all(m, v0, 'centerEye')

    # exposed machinery: nested hydraulic pistons on the shoulders
    for side, helper in ((1, 'pistonL'), (-1, 'pistonR')):
        v0 = len(m.pos)
        # outer sleeve from back plate to shoulder
        tube(m, [(side * 0.142, 0.396, -0.094), (side * 0.190, 0.452, -0.044)],
             [0.026, 0.024], 'metal', w_torso_y(0.42), seg=10, cap=True, outward=(side, 0.5, -0.3))
        # nested inner rod emerging from the sleeve
        tube(m, [(side * 0.190, 0.452, -0.044), (side * 0.226, 0.492, 0.006)],
             [0.015, 0.013], 'frame', w_torso_y(0.42), seg=9, cap=True, outward=(side, 0.5, -0.3))
        # collar rings on the sleeve
        for t in (0.28, 0.72):
            px = side * (0.142 + (0.190 - 0.142) * t)
            py = 0.396 + (0.452 - 0.396) * t
            pz = -0.094 + (-0.044 + 0.094) * t
            ring_tube(m, (px, py, pz), 0.027, 0.006, 'leather', w_torso_y(0.42), axis='y', seg=12, tube_seg=4)
        # hinge bracket on the pauldron
        disc(m, (side * 0.214, 0.436, 0.014), 0.030, 'metal', [(TORSO, 1.0)], seg=16, axis='x')
        disc(m, (side * 0.218, 0.436, 0.014), 0.016, 'frame', [(TORSO, 1.0)], seg=12, axis='x')
        _tag_all(m, v0, helper)

    # exposed arm machinery: hinge axles and nested forearm pistons
    for side in (1, -1):
        wu = ARM_UL if side > 0 else ARM_UR
        wl = ARM_LL if side > 0 else ARM_LR
        el = (side * 0.250, 0.130, 0.0)
        # elbow hinge axle pointing along x with hex caps
        tube(m, [(side * 0.292, 0.130, 0.0), (side * 0.322, 0.130, 0.0)], [0.030, 0.030], 'metal',
             blend((wu, 0.5), (wl, 0.5)), seg=12, cap=True, outward=(side, 0, 0))
        disc(m, (side * 0.326, 0.130, 0.0), 0.020, 'frame', blend((wu, 0.5), (wl, 0.5)), seg=6, axis='x')
        # nested piston on the back of the upper arm
        tube(m, [(side * 0.214, 0.370, -0.054), (side * 0.234, 0.270, -0.058)], [0.018, 0.016], 'metal',
             [(wu, 1.0)], seg=9, cap=True)
        tube(m, [(side * 0.234, 0.270, -0.058), (side * 0.244, 0.170, -0.056)], [0.011, 0.010], 'frame',
             [(wu, 1.0)], seg=8, cap=True)
        # forearm exposed rod beside the plate
        tube(m, [(side * 0.220, 0.040, -0.050), (side * 0.220, -0.040, -0.050)], [0.014, 0.012], 'metal',
             [(wl, 1.0)], seg=8, cap=True)
        # shoulder hinge disc
        disc(m, (side * 0.274, 0.426, 0.0), 0.026, 'metal', [(wu, 1.0)], seg=16, axis='x')
        disc(m, (side * 0.278, 0.426, 0.0), 0.013, 'frame', [(wu, 1.0)], seg=10, axis='x')
    # leg machinery: knee hinge axles, thigh and shin linkage rods
    for side in (1, -1):
        wt = THIGH_L if side > 0 else THIGH_R
        ws = SHIN_L if side > 0 else SHIN_R
        ky = -0.475
        tube(m, [(side * 0.150, ky, 0.0), (side * 0.190, ky, 0.0)], [0.042, 0.042], 'metal',
             blend((wt, 0.5), (ws, 0.5)), seg=12, cap=True, outward=(side, 0, 0))
        disc(m, (side * 0.194, ky, 0.0), 0.026, 'frame', blend((wt, 0.5), (ws, 0.5)), seg=6, axis='x')
        # nested pistons behind thigh and shin
        tube(m, [(side * 0.158, -0.150, -0.038), (side * 0.160, -0.330, -0.040)], [0.020, 0.018], 'metal',
             [(wt, 1.0)], seg=9, cap=True)
        tube(m, [(side * 0.160, -0.330, -0.040), (side * 0.162, -0.430, -0.040)], [0.011, 0.010], 'frame',
             [(wt, 1.0)], seg=8, cap=True)
        tube(m, [(side * 0.152, -0.520, -0.036), (side * 0.152, -0.700, -0.036)], [0.019, 0.017], 'metal',
             [(ws, 1.0)], seg=9, cap=True)
        tube(m, [(side * 0.152, -0.700, -0.036), (side * 0.152, -0.800, -0.036)], [0.010, 0.009], 'frame',
             [(ws, 1.0)], seg=8, cap=True)
        # worn scuffs on the thigh and shin plates
        for k, yy in enumerate((-0.250, -0.300)):
            box(m, (side * 0.110 + (k - 0.5) * 0.030, yy, 0.090), (0.030, 0.008, 0.006), 'frame', [(wt, 1.0)])
        for k, yy in enumerate((-0.610, -0.660)):
            box(m, (side * 0.110 + (k - 0.5) * 0.026, yy, 0.087), (0.024, 0.007, 0.006), 'frame', [(ws, 1.0)])


def build_chrome_reaper8(m, cfg):
    build_chrome_reaper(m, cfg)
    add_reaper_machinery8(m, cfg)
    add_crate8(m, cfg)
    return set()


PHASE8_BUILDERS = {
    'emerald-ace': build_emerald_ace8,
    'midnight-mercy': build_midnight_mercy8,
    'throttle': build_throttle8,
    'chrome-reaper': build_chrome_reaper8,
}
