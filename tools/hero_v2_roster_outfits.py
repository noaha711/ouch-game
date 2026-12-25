"""Outfit assembly for the 14 Phase 3 roster flyers."""
import numpy as np
from hero_mesh import (
    PELVIS, TORSO, HEAD, ARM_UL, ARM_LL, ARM_UR, ARM_LR,
    THIGH_L, SHIN_L, THIGH_R, SHIN_R, blend,
)
from hero_v2_atlas import uv, uv_frame
from hero_v2_parts import (
    loft, ellipsoid_custom, tube, panel, box, disc, ring_tube, spike,
    w_torso_y, w_leg_y, w_arm_y, w_shoulder, w_neck_y,
)
from hero_v2_roster_human_parts import *  # noqa: F401,F403
from hero_v2_roster_human_parts import _hand_w, _skin_uvf


def _shoulder_skin(mesh, cfg, side):
    ac = cfg['arm_xz']
    m = cfg.get('arm_xz', 1.0)
    ellipsoid_custom(mesh, (side * 0.188, 0.400, 0.0), (0.055 * ac, 0.049, 0.057 * ac), 'skin',
                     w_shoulder((side * 0.188, 0.400, 0.0), side, 0.32, 0.82),
                     lat_seg=6, lon_seg=10, uv_fn=_skin_uvf)


def _cuff(mesh, cfg, side, region='rib', y=-0.085, r=0.048, tube_r=0.012):
    ac = cfg['arm_xz']
    tr = min(tube_r, 0.010)
    ring_tube(mesh, (side * 0.250, y, 0.0), 0.043 * ac + 0.002 + tr * 0.4, tr, region,
              w_arm_y(y, side), axis='y', seg=14, tube_seg=5)


def _thigh_band(mesh, cfg, side, y, region='leather', r=0.078, tube_r=0.010):
    lc = cfg['leg_xz']
    ring_tube(mesh, (side * (0.100 if y > -0.35 else 0.108), y, 0.0), r * lc + 0.010, tube_r, region,
              w_leg_y(y, side), axis='y', seg=12, tube_seg=4)


def _trim_ring(mesh, cfg, y, region, rx, rz=None, tube_r=0.010, w=None):
    tc = cfg['torso_xz']
    rz = rx if rz is None else rz
    wa = w if w is not None else w_torso_y(y)
    ring_tube(mesh, (0.0, y, -0.016), 1.0, tube_r, region, wa, axis='y', seg=20, tube_seg=5)
    # ring_tube is circular; use a scaled loft strip instead for an elliptical hem


def _elliptical_band(mesh, cfg, y0, y1, rx, rz, region, w=None, seg=18, cz=-0.016):
    w = w if w is not None else w_torso_y((y0 + y1) / 2)
    rings = [
        {'y': y0, 'rx': rx, 'rz': rz, 'cz': cz, 'w': w},
        {'y': y1, 'rx': rx, 'rz': rz, 'cz': cz, 'w': w},
    ]
    loft(mesh, rings, seg, region, weights=None, superellipse=0.9)


# ------------------------------------------------------------------ 9-to-5er
def build_nine_to_five(mesh, cfg):
    tc = cfg['torso_xz']
    add_neck(mesh, cfg)
    add_torso_shell(mesh, cfg, region='hoodie', hem=0.025, seg=16)
    add_collar(mesh, cfg, region='tank', point=0.080, spread=0.078, y=0.476, z=0.100)
    for side in (1, -1):
        add_sleeve(mesh, side, cfg, region='hoodie', kind='long', extra=0.004, cap=True)
        _cuff(mesh, cfg, side, region='tank', y=-0.080, r=0.048, tube_r=0.011)
    # shirt placket and buttons
    for by in (0.390, 0.330, 0.270, 0.210, 0.150, 0.100):
        ellipsoid_custom(mesh, (0.0, by, 0.142 * tc), (0.008, 0.008, 0.006), 'metal', w_torso_y(by), lat_seg=3, lon_seg=6)
    # chest pocket
    panel(mesh, [(0.070 * tc, 0.365, 0.139 * tc), (0.125 * tc, 0.365, 0.130 * tc),
                 (0.125 * tc, 0.315, 0.132 * tc), (0.070 * tc, 0.315, 0.141 * tc)], 'hoodie', w_torso_y(0.34), double=True)
    add_pelvis_piece(mesh, cfg, region='denim', style='pants', waist=0.060)
    for side in (1, -1):
        add_leg_tube(mesh, side, cfg, region='denim', style='pants')
        add_shoe(mesh, side, cfg, style='dress_shoes')
    add_belt(mesh, cfg, region='leather', y=0.070)
    add_tie(mesh, cfg)
    add_briefcase(mesh, cfg)
    add_watch(mesh, cfg)
    add_hair(mesh, cfg, 'combed')
    add_glasses(mesh, cfg, 'round')
    return {'head', 'head_side', 'nose', 'hand_l', 'hand_r'}


# ------------------------------------------------------------------ Crash Nurse
def build_crash_nurse(mesh, cfg):
    tc = cfg['torso_xz']
    add_neck(mesh, cfg)
    add_torso_shell(mesh, cfg, region='hoodie', hem=0.080, seg=16)
    add_skirt_shell(mesh, cfg, region='hoodie', top_y=0.105, hem=-0.265, flare=0.060, seg=18, top_scale=0.98)
    # white apron front with bib
    panel(mesh, [(-0.078, 0.400, 0.150 * tc), (0.078, 0.400, 0.150 * tc),
                 (0.110, 0.090, 0.146 * tc), (-0.110, 0.090, 0.146 * tc)], 'tank', w_torso_y(0.25), double=True)
    # apron skirt panel
    panel(mesh, [(-0.110, 0.092, 0.150 * tc), (0.110, 0.092, 0.150 * tc),
                 (0.150, -0.210, 0.196 * tc), (-0.150, -0.210, 0.196 * tc)], 'tank',
          blend((PELVIS, 0.7), (TORSO, 0.3)), double=True)
    # apron waist ties
    for side in (1, -1):
        tube(mesh, [(side * 0.13, 0.105, 0.080), (side * 0.195 * tc, 0.100, -0.010),
                    (side * 0.170 * tc, 0.085, -0.110)], [0.014, 0.013, 0.010], 'tank', blend((PELVIS, 0.65), (TORSO, 0.35)), seg=6, cap=True)
    # red cross on the chest
    cxn, cyn, czn = 0.070 * tc, 0.345, 0.148 * tc
    box(mesh, (cxn, cyn, czn), (0.026, 0.064, 0.008), 'rib', w_torso_y(0.34))
    box(mesh, (cxn, cyn, czn + 0.002), (0.064, 0.026, 0.008), 'rib', w_torso_y(0.34))
    # collar and neckline
    add_collar(mesh, cfg, region='hoodie', point=0.070, spread=0.070, y=0.480, z=0.098)
    # breast pocket with pen
    panel(mesh, [(0.070 * tc, 0.300, 0.148 * tc), (0.118 * tc, 0.300, 0.140 * tc),
                 (0.118 * tc, 0.250, 0.142 * tc), (0.070 * tc, 0.250, 0.150 * tc)], 'hoodie', w_torso_y(0.28), double=True)
    tube(mesh, [(0.090 * tc, 0.306, 0.152 * tc), (0.090 * tc, 0.334, 0.150 * tc)], 0.006, 'rib', w_torso_y(0.32), seg=5, cap=True)
    for side in (1, -1):
        add_sleeve(mesh, side, cfg, region='hoodie', kind='short', extra=0.004, cap=True)
        add_arm_skin(mesh, side, cfg, region='skin', y_top=0.245, y_bot=-0.095)
    # stockings and clogs
    for side in (1, -1):
        add_leg_tube(mesh, side, cfg, region='denim', style='leggings')
        add_shoe(mesh, side, cfg, style='clogs')
    add_stethoscope(mesh, cfg)
    add_badge(mesh, cfg)
    add_clipboard(mesh, cfg)
    add_gloves(mesh, cfg, region='tank', scale=0.98)
    add_watch(mesh, cfg)
    add_hair(mesh, cfg, 'bun')
    add_nurse_cap(mesh, cfg)
    return {'head', 'head_side', 'nose', 'hand_l', 'hand_r'}


# ------------------------------------------------------------------ Vacation Disaster
def build_vacation_disaster(mesh, cfg):
    tc = cfg['torso_xz']
    add_neck(mesh, cfg)
    # open short-sleeved floral shirt over the bare chest (base torso kept)
    add_torso_shell(mesh, cfg, region='hoodie', hem=-0.005, scale=1.06, gap=0.44, seg=18, inner_region='tank')
    add_collar(mesh, cfg, region='hoodie', point=0.090, spread=0.092, y=0.480, z=0.102)
    for side in (1, -1):
        add_sleeve(mesh, side, cfg, region='hoodie', kind='short', extra=0.010, cap=True)
        add_arm_skin(mesh, side, cfg, region='skin', y_top=0.245, y_bot=-0.095)
        ring_tube(mesh, (side * 0.231, 0.245, 0.0), 0.060 * cfg['arm_xz'] + 0.014, 0.008, 'tank', w_arm_y(0.245, side), axis='y', seg=12, tube_seg=4)
    # shirt hem is loose and untucked
    _elliptical_band(mesh, cfg, -0.020, 0.004, 0.196 * tc, 0.136 * tc, 'hoodie', w_torso_y(0.0), seg=18)
    # short boardshorts, bare legs and sandals
    add_pelvis_piece(mesh, cfg, region='denim', style='shorts', waist=0.062)
    for side in (1, -1):
        add_leg_tube(mesh, side, cfg, region='denim', style='shorts')
        add_leg_skin(mesh, side, cfg, region='skin', y_top=-0.28, y_bot=-0.885)
        add_shoe(mesh, side, cfg, style='sandals')
    # drawstring
    for side in (1, -1):
        tube(mesh, [(0.0, 0.085, 0.142 * tc), (side * 0.022, 0.030, 0.146 * tc)], 0.006, 'tank', blend((PELVIS, 0.7), (TORSO, 0.3)), seg=5, cap=True)
        ellipsoid_custom(mesh, (side * 0.022, 0.025, 0.147 * tc), (0.008, 0.012, 0.008), 'tank', [(PELVIS, 1.0)], lat_seg=3, lon_seg=6)
    # bare feet peeking under the sandals are part of the sandal skin ellipsoid
    add_camera(mesh, cfg)
    add_hair(mesh, cfg, 'buzz')
    add_glasses(mesh, cfg, 'sunglasses')
    return {'torso', 'head', 'head_side', 'nose', 'hand_l', 'hand_r'}


# ------------------------------------------------------------------ Castaway
def build_castaway(mesh, cfg):
    tc = cfg['torso_xz']
    add_neck(mesh, cfg)
    add_torso_shell(mesh, cfg, region='hoodie', hem=-0.035, seg=18, flare=0.010)
    add_pelvis_piece(mesh, cfg, region='hoodie', style='shorts', waist=0.075)
    # below the waist the cast continues into a rigid hip cast
    rings = [
        {'y': 0.085, 'rx': 0.204 * tc, 'rz': 0.144 * tc, 'cz': -0.016, 'w': blend((PELVIS, 0.5), (TORSO, 0.5))},
        {'y': -0.020, 'rx': 0.200 * tc, 'rz': 0.142 * tc, 'cz': -0.014, 'w': blend((PELVIS, 0.85), (TORSO, 0.15))},
        {'y': -0.130, 'rx': 0.190 * tc, 'rz': 0.136 * tc, 'cz': -0.012, 'w': [(PELVIS, 1.0)]},
    ]
    loft(mesh, rings, 18, 'hoodie', weights=None, superellipse=0.88,
         uv_fn=lambda u, v, r, i: uv('hoodie', u, 0.05 + 0.8 * v))
    # waist and hip wraps
    _elliptical_band(mesh, cfg, -0.010, 0.025, 0.208 * tc, 0.148 * tc, 'tank', blend((PELVIS, 0.7), (TORSO, 0.3)), seg=18)
    for side in (1, -1):
        add_leg_tube(mesh, side, cfg, region='hoodie', style='leggings', extra=0.018)
        # extra wrap bands at the knee and ankle
        for y, r in ((-0.46, 0.072), (-0.52, 0.070), (-0.80, 0.060), (-0.86, 0.056)):
            ring_tube(mesh, (side * 0.108, y, 0.0), r * cfg['leg_xz'] + 0.016, 0.009, 'tank', w_leg_y(y, side), axis='y', seg=12, tube_seg=4)
        add_sleeve(mesh, side, cfg, region='hoodie', kind='cast', extra=0.020, cap=True)
        for y in (0.145, 0.110):
            ring_tube(mesh, (side * 0.250, y, 0.0), 0.060 * cfg['arm_xz'] + 0.018, 0.008, 'tank', w_arm_y(y, side), axis='y', seg=12, tube_seg=4)
        ring_tube(mesh, (side * 0.250, -0.075, 0.0), 0.052 * cfg['arm_xz'] + 0.016, 0.009, 'tank', _hand_w(side), axis='y', seg=12, tube_seg=4)
        add_shoe(mesh, side, cfg, style='slippers')
    # both legs are joined inside a hip spica band
    _elliptical_band(mesh, cfg, -0.160, -0.125, 0.198 * tc, 0.142 * tc, 'hoodie', [(PELVIS, 1.0)], seg=18)
    # shoulder wraps
    for side in (1, -1):
        ring_tube(mesh, (side * 0.196, 0.400, 0.0), 0.078 * cfg['arm_xz'] + 0.016, 0.010, 'tank',
                  w_shoulder((side * 0.196, 0.400, 0.0), side, 0.3, 0.8), axis='y', seg=12, tube_seg=4)
    add_sling(mesh, cfg)
    add_head_bandage(mesh, cfg)
    add_hair(mesh, cfg, 'shag')
    return {'head', 'head_side', 'nose', 'hand_l', 'hand_r'}


# ------------------------------------------------------------------ Jungle Jinx
def build_jungle_jinx(mesh, cfg):
    tc = cfg['torso_xz']
    ac = cfg['arm_xz']
    lc = cfg['leg_xz']
    add_neck(mesh, cfg)
    # fitted leaf-green crop top
    add_torso_shell(mesh, cfg, region='hoodie', hem=0.165, seg=16)
    add_skirt_shell(mesh, cfg, region='hoodie', top_y=0.175, hem=0.140, flare=0.004, seg=16)
    # shoulder straps
    for side in (1, -1):
        panel(mesh, [(side * 0.050 * tc, 0.490, 0.085 * tc), (side * 0.098 * tc, 0.452, 0.070 * tc),
                     (side * 0.098 * tc, 0.452, -0.070 * tc), (side * 0.050 * tc, 0.490, -0.060 * tc)],
              'hoodie', w_torso_y(0.45), double=True)
    # bare midriff between the crop top and the leaf skirt
    rings = [
        {'y': 0.010, 'rx': 0.184 * tc, 'rz': 0.126 * tc, 'cz': -0.016, 'w': blend((PELVIS, 0.8), (TORSO, 0.2))},
        {'y': 0.070, 'rx': 0.180 * tc, 'rz': 0.124 * tc, 'cz': -0.016, 'w': blend((PELVIS, 0.5), (TORSO, 0.5))},
        {'y': 0.130, 'rx': 0.182 * tc, 'rz': 0.126 * tc, 'cz': -0.016, 'w': blend((PELVIS, 0.25), (TORSO, 0.75))},
        {'y': 0.185, 'rx': 0.188 * tc, 'rz': 0.130 * tc, 'cz': -0.016, 'w': w_torso_y(0.185)},
    ]
    loft(mesh, rings, 16, 'skin', weights=None, cap_bottom=False, uv_fn=_skin_uvf, superellipse=0.88)
    # layered leaf skirt and ornament belt (includes under-shorts)
    add_leaf_skirt(mesh, cfg)
    # bare arms with connected shoulders
    for side in (1, -1):
        _shoulder_skin(mesh, cfg, side)
        add_arm_skin(mesh, side, cfg, region='skin', y_top=0.400, y_bot=-0.095)
    add_arm_bands(mesh, cfg, region='metal')
    # bare legs and tall brown boots
    for side in (1, -1):
        add_leg_skin(mesh, side, cfg, region='skin', y_top=-0.16, y_bot=-0.885)
        add_shoe(mesh, side, cfg, style='tall_boots')
        _thigh_band(mesh, cfg, side, -0.432, region='leather', r=0.076, tube_r=0.010)
    add_hair(mesh, cfg, 'curly')
    return {'head', 'head_side', 'nose', 'hand_l', 'hand_r'}


# ------------------------------------------------------------------ Dusty Drifter
def build_dusty_drifter(mesh, cfg):
    tc = cfg['torso_xz']
    add_neck(mesh, cfg)
    add_torso_shell(mesh, cfg, region='hoodie', hem=-0.015, seg=16)
    add_collar(mesh, cfg, region='hoodie', point=0.085, spread=0.090, y=0.478, z=0.104)
    for side in (1, -1):
        add_sleeve(mesh, side, cfg, region='hoodie', kind='short', extra=0.008, cap=True)
        add_arm_skin(mesh, side, cfg, region='skin', y_top=0.245, y_bot=-0.095)
        ring_tube(mesh, (side * 0.231, 0.245, 0.0), 0.058 * cfg['arm_xz'] + 0.012, 0.008, 'rib', w_arm_y(0.245, side), axis='y', seg=12, tube_seg=4)
    # chest pockets with buttoned flaps
    for side in (1, -1):
        panel(mesh, [(side * 0.040 * tc, 0.365, 0.144 * tc), (side * 0.100 * tc, 0.365, 0.136 * tc),
                     (side * 0.100 * tc, 0.300, 0.138 * tc), (side * 0.040 * tc, 0.300, 0.146 * tc)], 'hoodie', w_torso_y(0.33), double=True)
        box(mesh, (side * 0.070 * tc, 0.365, 0.147 * tc), (0.064, 0.020, 0.008), 'rib', w_torso_y(0.36))
    for by in (0.430, 0.370, 0.310, 0.250, 0.190, 0.130):
        ellipsoid_custom(mesh, (0.0, by, 0.143 * tc), (0.007, 0.007, 0.006), 'metal', w_torso_y(by), lat_seg=3, lon_seg=6)
    add_pelvis_piece(mesh, cfg, region='denim', style='pants', waist=0.070)
    add_belt(mesh, cfg, region='leather', y=0.075)
    # belt pouch
    box(mesh, (-0.150 * tc, 0.052, 0.090), (0.070, 0.085, 0.050), 'leather', blend((PELVIS, 0.7), (TORSO, 0.3)))
    box(mesh, (-0.150 * tc, 0.085, 0.118), (0.074, 0.022, 0.024), 'rib', blend((PELVIS, 0.7), (TORSO, 0.3)))
    for side in (1, -1):
        add_leg_tube(mesh, side, cfg, region='denim', style='pants')
        add_shoe(mesh, side, cfg, style='work_boots')
        # cargo pocket on the outer thigh
        box(mesh, (side * 0.182 * cfg['leg_xz'], -0.300, 0.020), (0.030, 0.105, 0.085), 'denim', w_leg_y(-0.30, side))
    add_backpack(mesh, cfg, region='leather', strap_region='leather', scale=1.0)
    add_beard(mesh, cfg, full=True)
    add_hair(mesh, cfg, 'sidepart')
    return {'head', 'head_side', 'nose', 'hand_l', 'hand_r'}


# ------------------------------------------------------------------ Emerald Ace
def build_emerald_ace(mesh, cfg):
    tc = cfg['torso_xz']
    add_neck(mesh, cfg)
    # cream undershirt visible at the V-neck
    rings = [
        {'y': 0.390, 'rx': 0.120 * tc, 'rz': 0.106 * tc, 'cz': -0.010, 'w': w_torso_y(0.39)},
        {'y': 0.450, 'rx': 0.110 * tc, 'rz': 0.100 * tc, 'cz': -0.006, 'w': w_torso_y(0.45)},
        {'y': 0.500, 'rx': 0.080 * tc, 'rz': 0.080 * tc, 'cz': -0.004, 'w': w_torso_y(0.50)},
    ]
    loft(mesh, rings, 14, 'tank', weights=None, uv_fn=lambda u, v, r, i: uv('tank', u, v))
    # green tunic with a flared hem to mid-thigh
    add_torso_shell(mesh, cfg, region='hoodie', hem=0.000, seg=18)
    add_skirt_shell(mesh, cfg, region='hoodie', top_y=0.090, hem=-0.180, flare=0.070, seg=20)
    # gold hem trim
    _elliptical_band(mesh, cfg, -0.186, -0.168, 0.268 * tc, 0.208 * tc, 'rib',
                     blend((PELVIS, 0.6), (TORSO, 0.4)), seg=20)
    # V-neck gold trim
    for side in (1, -1):
        tube(mesh, [(side * 0.068 * tc, 0.490, 0.086 * tc), (side * 0.036 * tc, 0.425, 0.138 * tc),
                    (0.0, 0.360, 0.146 * tc)], 0.010, 'rib', w_torso_y(0.43), seg=6, cap=True, outward=(0, 0, 1))
    for side in (1, -1):
        add_sleeve(mesh, side, cfg, region='tank', kind='long', extra=0.002, cap=True)
        _cuff(mesh, cfg, side, region='rib', y=-0.080, r=0.048, tube_r=0.011)
    add_belt(mesh, cfg, region='leather', y=0.070)
    # belt pouch and gold buckle
    box(mesh, (0.155 * tc, 0.045, 0.085), (0.066, 0.090, 0.052), 'leather', blend((PELVIS, 0.7), (TORSO, 0.3)))
    box(mesh, (0.155 * tc, 0.084, 0.114), (0.070, 0.020, 0.022), 'rib', blend((PELVIS, 0.7), (TORSO, 0.3)))
    add_pelvis_piece(mesh, cfg, region='denim', style='pants', waist=0.070)
    for side in (1, -1):
        add_leg_tube(mesh, side, cfg, region='denim', style='pants')
        add_shoe(mesh, side, cfg, style='tall_boots')
        _thigh_band(mesh, cfg, side, -0.432, region='rib', r=0.078, tube_r=0.011)
    add_ears_pointed(mesh, cfg)
    add_sword_shield(mesh, cfg)
    add_hair(mesh, cfg, 'hero')
    add_hero_cap(mesh, cfg)
    return {'head', 'head_side', 'nose', 'hand_l', 'hand_r'}


# ------------------------------------------------------------------ Viper Vale
def build_viper_vale(mesh, cfg):
    tc = cfg['torso_xz']
    add_neck(mesh, cfg)
    add_torso_shell(mesh, cfg, region='hoodie', hem=0.045, seg=16)
    # high athletic collar
    ring = [
        {'y': 0.505, 'rx': 0.086 * tc, 'rz': 0.086 * tc, 'cz': -0.002, 'w': w_torso_y(0.50)},
        {'y': 0.540, 'rx': 0.072 * tc, 'rz': 0.072 * tc, 'cz': 0.000, 'w': blend((TORSO, 0.6), (HEAD, 0.4))},
    ]
    loft(mesh, ring, 14, 'hoodie', weights=None)
    for side in (1, -1):
        add_sleeve(mesh, side, cfg, region='hoodie', kind='short', extra=0.003, cap=True)
        add_arm_skin(mesh, side, cfg, region='skin', y_top=0.250, y_bot=-0.095)
        ring_tube(mesh, (side * 0.229, 0.252, 0.0), 0.058 * cfg['arm_xz'] + 0.008, 0.007, 'rib', w_arm_y(0.252, side), axis='y', seg=12, tube_seg=4)
        add_gloves(mesh, cfg, region='leather', scale=0.96)
    add_pelvis_piece(mesh, cfg, region='denim', style='shorts', waist=0.060)
    for side in (1, -1):
        add_leg_tube(mesh, side, cfg, region='denim', style='shorts')
        add_leg_skin(mesh, side, cfg, region='skin', y_top=-0.28, y_bot=-0.885)
        add_shoe(mesh, side, cfg, style='tall_boots')
        _thigh_band(mesh, cfg, side, -0.432, region='leather', r=0.074, tube_r=0.010)
    # diagonal chest strap, thigh rig and compact backpack
    add_chest_strap(mesh, cfg)
    add_thigh_strap(mesh, cfg, holster=False)
    add_backpack(mesh, cfg, region='tank', strap_region='leather', scale=0.70)
    # thigh arm band accent
    ring_tube(mesh, (0.0, 0.070, -0.016), 0.192 * tc, 0.012, 'leather', blend((PELVIS, 0.7), (TORSO, 0.3)), axis='y', seg=18, tube_seg=4)
    add_hair(mesh, cfg, 'ponytail')
    return {'head', 'head_side', 'nose', 'hand_l', 'hand_r'}


# ------------------------------------------------------------------ Jack Crash
def build_jack_crash(mesh, cfg):
    tc = cfg['torso_xz']
    add_neck(mesh, cfg)
    # dark tactical shirt
    add_torso_shell(mesh, cfg, region='tank', hem=0.010, seg=16)
    # tan sheepskin bomber jacket, open at the front
    add_torso_shell(mesh, cfg, region='hoodie', hem=-0.020, gap=0.40, seg=18, flare=0.012, inner_region='rib')
    # cream fleece hem band
    _elliptical_band(mesh, cfg, -0.038, 0.004, 0.214 * tc, 0.152 * tc, 'rib', w_torso_y(0.0), seg=18)
    # thick fleece collar around the shoulders and neck
    for side in (1, -1):
        tube(mesh, [(side * 0.010, 0.492, 0.086 * tc), (side * 0.075 * tc, 0.482, 0.060 * tc),
                    (side * 0.120 * tc, 0.462, -0.012), (side * 0.080 * tc, 0.470, -0.092)],
             [0.030, 0.034, 0.036, 0.030], 'rib', w_torso_y(0.47), seg=9, cap=True, outward=(side, 0, 1))
        # lapel
        panel(mesh, [(side * 0.036 * tc, 0.470, 0.100 * tc), (side * 0.120 * tc, 0.440, 0.088 * tc),
                     (side * 0.110 * tc, 0.320, 0.138 * tc), (side * 0.030 * tc, 0.360, 0.142 * tc)], 'hoodie',
              w_torso_y(0.40), double=True)
        add_sleeve(mesh, side, cfg, region='hoodie', kind='long', extra=0.014, cap=True)
        # fleece cuffs
        _cuff(mesh, cfg, side, region='rib', y=-0.070, r=0.050, tube_r=0.018)
        # zip seam strip down the jacket front
        tube(mesh, [(side * 0.024, 0.450, 0.142 * tc), (side * 0.028, 0.300, 0.148 * tc),
                    (side * 0.032, 0.120, 0.142 * tc), (side * 0.034, -0.010, 0.136 * tc)], 0.008, 'metal',
             w_torso_y(0.25), seg=5, cap=True, outward=(0, 0, 1))
    add_pelvis_piece(mesh, cfg, region='denim', style='pants', waist=0.070)
    add_belt(mesh, cfg, region='leather', y=0.078)
    for side in (1, -1):
        add_leg_tube(mesh, side, cfg, region='denim', style='pants')
        add_shoe(mesh, side, cfg, style='combat_boots')
        box(mesh, (side * 0.184 * cfg['leg_xz'], -0.300, 0.020), (0.032, 0.110, 0.088), 'denim', w_leg_y(-0.30, side))
        box(mesh, (side * 0.186 * cfg['leg_xz'], -0.265, 0.020), (0.036, 0.028, 0.092), 'rib', w_leg_y(-0.27, side))
    add_thigh_strap(mesh, cfg, holster=True)
    add_hair(mesh, cfg, 'quiff')
    return {'head', 'head_side', 'nose', 'hand_l', 'hand_r'}


# ------------------------------------------------------------------ Midnight Mercy
def build_midnight_mercy(mesh, cfg):
    tc = cfg['torso_xz']
    add_neck(mesh, cfg)
    # dark inner top and fitted long coat
    add_torso_shell(mesh, cfg, region='tank', hem=0.055, seg=16)
    add_torso_shell(mesh, cfg, region='hoodie', hem=0.010, gap=0.30, seg=18, inner_region='rib')
    add_skirt_shell(mesh, cfg, region='hoodie', top_y=0.095, hem=-0.415, flare=0.090, gap=0.30, seg=22)
    # high dramatic collar
    for side in (1, -1):
        pts = [(side * 0.050 * tc, 0.480, 0.060), (side * 0.085 * tc, 0.545, 0.020),
               (side * 0.095 * tc, 0.600, -0.020)]
        tube(mesh, pts, [0.036, 0.040, 0.030], 'hoodie', blend((TORSO, 0.5), (HEAD, 0.5)), seg=8, cap=True,
             outward=(side, 0, 0))
    for side in (1, -1):
        add_sleeve(mesh, side, cfg, region='hoodie', kind='long', extra=0.010, cap=True)
        _cuff(mesh, cfg, side, region='rib', y=-0.080, r=0.048, tube_r=0.012)
        # silver seam line down the front edge of the coat
        tube(mesh, [(side * 0.070 * tc, 0.455, 0.122 * tc), (side * 0.090 * tc, 0.250, 0.142 * tc),
                    (side * 0.108 * tc, 0.080, 0.134 * tc), (side * 0.145 * tc, -0.250, 0.148 * tc)],
             0.008, 'rib', w_torso_y(0.25), seg=5, cap=True, outward=(0, 0, 1))
    add_belt(mesh, cfg, region='frame', y=0.068, buckle='metal')
    for side in (1, -1):
        add_leg_tube(mesh, side, cfg, region='denim', style='leggings')
        add_shoe(mesh, side, cfg, style='tall_boots')
        _thigh_band(mesh, cfg, side, -0.432, region='frame', r=0.072, tube_r=0.009)
    add_choker(mesh, cfg)
    add_hair(mesh, cfg, 'long')
    return {'head', 'head_side', 'nose', 'hand_l', 'hand_r'}


# ------------------------------------------------------------------ Captain Catastrophe
def build_captain_catastrophe(mesh, cfg):
    tc = cfg['torso_xz']
    add_neck(mesh, cfg)
    add_torso_shell(mesh, cfg, region='tank', hem=0.030, seg=16)
    add_collar(mesh, cfg, region='tank', point=0.085, spread=0.085, y=0.482, z=0.104)
    # long navy captain's coat
    add_torso_shell(mesh, cfg, region='hoodie', hem=0.000, gap=0.34, seg=18, flare=0.012, inner_region='leather')
    add_skirt_shell(mesh, cfg, region='hoodie', top_y=0.095, hem=-0.335, flare=0.085, gap=0.34, seg=22)
    # gold coat front trim and buttons
    for side in (1, -1):
        tube(mesh, [(side * 0.068 * tc, 0.455, 0.126 * tc), (side * 0.084 * tc, 0.250, 0.146 * tc),
                    (side * 0.100 * tc, 0.080, 0.136 * tc), (side * 0.140 * tc, -0.200, 0.160 * tc)],
             0.010, 'metal', w_torso_y(0.25), seg=5, cap=True, outward=(0, 0, 1))
        for by in (0.400, 0.330, 0.260, 0.190):
            ellipsoid_custom(mesh, (side * 0.110 * tc, by, 0.138 * tc + (0.400 - by) * 0.02), (0.014, 0.014, 0.010),
                             'metal', w_torso_y(by), lat_seg=3, lon_seg=6)
        add_sleeve(mesh, side, cfg, region='hoodie', kind='long', extra=0.012, cap=True)
        _cuff(mesh, cfg, side, region='rib', y=-0.078, r=0.050, tube_r=0.014)
        _cuff(mesh, cfg, side, region='metal', y=-0.045, r=0.050, tube_r=0.007)
    # cream shirt front between the open coat
    panel(mesh, [(-0.050 * tc, 0.450, 0.138 * tc), (0.050 * tc, 0.450, 0.138 * tc),
                 (0.055 * tc, 0.100, 0.140 * tc), (-0.055 * tc, 0.100, 0.140 * tc)], 'tank', w_torso_y(0.27), double=True)
    for by in (0.380, 0.310, 0.240, 0.170):
        ellipsoid_custom(mesh, (0.0, by, 0.148 * tc), (0.008, 0.008, 0.006), 'metal', w_torso_y(by), lat_seg=3, lon_seg=6)
    add_sash(mesh, cfg)
    add_epaulettes(mesh, cfg)
    add_belt(mesh, cfg, region='leather', y=0.075)
    # big gold buckle
    box(mesh, (0.0, 0.075, 0.140 * tc), (0.078, 0.062, 0.022), 'metal', blend((PELVIS, 0.65), (TORSO, 0.35)))
    # high coat collar
    for side in (1, -1):
        tube(mesh, [(side * 0.045 * tc, 0.482, 0.072), (side * 0.082 * tc, 0.530, 0.030),
                    (side * 0.092 * tc, 0.572, -0.012)], [0.032, 0.036, 0.026], 'hoodie',
             blend((TORSO, 0.55), (HEAD, 0.45)), seg=8, cap=True, outward=(side, 0, 0))
    add_pelvis_piece(mesh, cfg, region='denim', style='pants', waist=0.070)
    for side in (1, -1):
        add_leg_tube(mesh, side, cfg, region='denim', style='pants')
        add_shoe(mesh, side, cfg, style='tall_boots')
        _thigh_band(mesh, cfg, side, -0.432, region='leather', r=0.080, tube_r=0.012)
    add_beard(mesh, cfg, full=True)
    add_hair(mesh, cfg, 'wavy')
    add_eyepatch(mesh, cfg)
    add_tricorn(mesh, cfg)
    return {'head', 'head_side', 'nose', 'hand_l', 'hand_r'}
