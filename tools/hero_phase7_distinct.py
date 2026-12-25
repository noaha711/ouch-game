"""Phase 7 — Four flyers with distinct body language.

Four existing roster flyers (dusty-drifter, jack-crash, viper-vale, jungle-jinx)
get approved model detail: real low-poly hands on helper bones, a patched pack
with thick shoulder straps, a shoulder radio and closed holster, teal courier
layers with secured thigh rigs, layered leaf panels, lucky beads and a folded
hand-drawn map.  Identities, rigs and gameplay are unchanged.
"""
import numpy as np
from hero_mesh import (
    PELVIS, TORSO, HEAD, ARM_UL, ARM_LL, ARM_UR, ARM_LR,
    THIGH_L, SHIN_L, THIGH_R, SHIN_R, blend,
)
from hero_v2_atlas import uv
from hero_v2_parts import (
    loft, ellipsoid_custom, tube, panel, box, disc, ring_tube,
    w_torso_y, w_leg_y, w_arm_y, w_shoulder, w_neck_y,
)
from hero_v2_roster_human_parts import *  # noqa: F401,F403
from hero_v2_roster_human_parts import _hand_w, _skin_uvf, _foot_w
from hero_v2_roster_outfits import _cuff, _elliptical_band, _shoulder_skin, _thigh_band
from hero_phase6_everyday import add_hand6

PACK_PIVOT = (0.0, 0.27, -0.19)
RADIO_PIVOT = (0.136, 0.446, 0.104)
MAP_PIVOT = (0.0, 0.20, 0.30)
MAP_CREASE_L = (-0.10, 0.20, 0.30)
MAP_CREASE_R = (0.10, 0.20, 0.30)
BEADS_PIVOT = (0.0, 0.470, 0.095)


def _tag_all(m, v0, helper, weight=1.0):
    if m.tags is not None:
        m.tag(v0, len(m.pos), helper, weight)


# ================================================================== Drifter
def add_pack7(m, cfg):
    """Sun-faded patched backpack on its own helper, with thick shoulder straps
    that stay weighted to the torso/shoulders."""
    tc = cfg['torso_xz']
    w_t = w_torso_y(0.28)
    cx, cy, cz = 0.0, 0.265, -0.210 * tc
    W, Ht, D = 0.292, 0.315, 0.158
    v_pack = len(m.pos)
    # canvas body, rounded top and heavy bottom seam
    box(m, (cx, cy, cz), (W, Ht, D), 'leather', w_t)
    ellipsoid_custom(m, (cx, cy + Ht * 0.5 - 0.012, cz), (W * 0.47, 0.055, D * 0.54), 'leather', w_t,
                     lat_seg=6, lon_seg=14)
    box(m, (cx, cy - Ht * 0.5 + 0.014, cz), (W + 0.010, 0.034, D + 0.010), 'leather', w_t)
    # top flap in sun-faded knit with two leather buckle straps
    box(m, (cx, cy + 0.088, cz - D * 0.5 - 0.012), (W * 0.86, 0.128, 0.030), 'rib', w_t)
    box(m, (cx, cy + 0.088, cz + D * 0.5 + 0.010), (W * 0.86, 0.112, 0.022), 'rib', w_t)
    for dx in (-0.082, 0.082):
        box(m, (cx + dx, cy + 0.030, cz - D * 0.5 - 0.024), (0.030, 0.155, 0.016), 'leather', w_t)
        box(m, (cx + dx, cy - 0.040, cz - D * 0.5 - 0.028), (0.044, 0.038, 0.018), 'metal', w_t)
    # rear pocket with flap and stitched seam
    box(m, (cx, cy - 0.078, cz - D * 0.5 - 0.020), (W * 0.66, 0.108, 0.036), 'leather', w_t)
    box(m, (cx, cy - 0.026, cz - D * 0.5 - 0.026), (W * 0.68, 0.034, 0.040), 'rib', w_t)
    # side bottle pockets
    for sx in (-1, 1):
        box(m, (cx + sx * (W * 0.5 + 0.018), cy - 0.060, cz + 0.008), (0.060, 0.150, 0.115), 'leather', w_t)
        box(m, (cx + sx * (W * 0.5 + 0.022), cy + 0.010, cz + 0.008), (0.064, 0.030, 0.120), 'rib', w_t)
    # sewn-on patches: a tan square, a dark diamond and a pale strip with stitches
    box(m, (cx - 0.056, cy + 0.018, cz - D * 0.5 - 0.035), (0.092, 0.084, 0.010), 'rib', w_t, rot_y=0.0)
    box(m, (cx - 0.056, cy + 0.018, cz - D * 0.5 - 0.041), (0.066, 0.058, 0.006), 'tank', w_t)
    for k in range(4):
        box(m, (cx - 0.104 + k * 0.032, cy + 0.070, cz - D * 0.5 - 0.039), (0.015, 0.007, 0.008), 'frame', w_t)
        box(m, (cx - 0.104 + k * 0.032, cy - 0.034, cz - D * 0.5 - 0.039), (0.015, 0.007, 0.008), 'frame', w_t)
    box(m, (cx + 0.064, cy - 0.030, cz - D * 0.5 - 0.043), (0.074, 0.074, 0.010), 'denim', w_t, rot_y=0.0)
    box(m, (cx + 0.064, cy - 0.030, cz - D * 0.5 - 0.049), (0.040, 0.040, 0.006), 'metal', w_t)
    box(m, (cx + 0.070, cy + 0.086, cz - D * 0.5 - 0.028), (0.104, 0.030, 0.010), 'tank', w_t)
    # rolled blanket on top, held by two straps
    tube(m, [(cx - W * 0.44, cy + Ht * 0.5 + 0.045, cz + 0.006),
             (cx + W * 0.44, cy + Ht * 0.5 + 0.045, cz + 0.006)],
         0.038, 'tank', w_t, seg=10, cap=True, outward=(0, 1, 0))
    for dx in (-0.090, 0.090):
        ring_tube(m, (cx + dx, cy + Ht * 0.5 + 0.045, cz + 0.006), 0.041, 0.008, 'leather', w_t,
                  axis='x', seg=12, tube_seg=4)
    # a small enamel mug clipped to the side
    tube(m, [(cx + W * 0.5 + 0.045, cy - 0.030, cz + 0.070),
             (cx + W * 0.5 + 0.045, cy + 0.030, cz + 0.070)], [0.028, 0.028], 'metal', w_t,
         seg=12, cap=True, outward=(0, 0, 1))
    ring_tube(m, (cx + W * 0.5 + 0.045, cy + 0.005, cz + 0.070), 0.028, 0.006, 'frame', w_t, axis='y', seg=12, tube_seg=4)
    _tag_all(m, v_pack, 'pack')

    # thick padded shoulder straps: sit on top of the shoulders and run down the
    # chest to the belt; they stay on the torso when the pack sways.
    for side in (1, -1):
        pts = [(side * 0.098, 0.395, -0.145 * tc), (side * 0.112, 0.452, -0.070),
               (side * 0.118, 0.480, 0.012), (side * 0.114, 0.462, 0.088),
               (side * 0.104, 0.380, 0.136 * tc), (side * 0.094, 0.250, 0.150 * tc),
               (side * 0.086, 0.125, 0.146 * tc)]
        ws = [w_torso_y(0.38), w_torso_y(0.45), w_torso_y(0.47), w_torso_y(0.45),
              w_torso_y(0.36), w_torso_y(0.25), w_torso_y(0.13)]
        tube(m, pts, 0.021, 'leather', ws, seg=9, cap=True, outward=(side, 0.2, 0.4),
             uv_fn=lambda t, a: uv('leather', a, 0.1 + 0.8 * t))
        # padded top panel that visibly rests on the shoulder
        ellipsoid_custom(m, (side * 0.117, 0.486, 0.018), (0.034, 0.021, 0.094), 'rib', w_torso_y(0.47),
                         lat_seg=6, lon_seg=12)
        # lower adjuster strap and metal buckle on the chest
        tube(m, [(side * 0.092, 0.265, 0.154 * tc), (side * 0.080, 0.150, 0.148 * tc)],
             0.010, 'rib', w_torso_y(0.20), seg=6, cap=True, outward=(0, 0, 1))
        box(m, (side * 0.088, 0.215, 0.158 * tc), (0.038, 0.032, 0.014), 'metal', w_torso_y(0.22))
    # sternum strap and central buckle (the buckle knocks on the hitch)
    tube(m, [(-0.098, 0.365, 0.142 * tc), (-0.030, 0.352, 0.155 * tc),
             (0.030, 0.352, 0.155 * tc), (0.098, 0.365, 0.142 * tc)],
         0.012, 'leather', w_torso_y(0.355), seg=6, cap=True, outward=(0, 0, 1))
    box(m, (0.0, 0.352, 0.156 * tc), (0.056, 0.042, 0.020), 'metal', w_torso_y(0.35))
    box(m, (0.0, 0.352, 0.163 * tc), (0.032, 0.024, 0.012), 'frame', w_torso_y(0.35))
    # loose strap tail and small dangling buckle on the pack side
    v_tail = len(m.pos)
    tube(m, [(0.155, 0.355, -0.150), (0.168, 0.285, -0.175), (0.162, 0.215, -0.165)],
         0.012, 'rib', w_torso_y(0.30), seg=5, cap=True)
    box(m, (0.162, 0.198, -0.162), (0.034, 0.024, 0.014), 'metal', w_torso_y(0.30))
    _tag_all(m, v_tail, 'pack')


def add_rolled_sleeves7(m, cfg, region='hoodie'):
    tc = cfg['torso_xz']
    ac = cfg['arm_xz']
    for side in (1, -1):
        sh = (side * 0.192, 0.398, 0.0)
        pts = [sh, (side * 0.212, 0.340, 0.0), (side * 0.232, 0.260, 0.0), (side * 0.242, 0.195, 0.0)]
        rad = [(r * ac + 0.009) for r in (0.060, 0.058, 0.055, 0.052)]
        ws = [w_shoulder(sh, side, 0.26, 0.80), w_shoulder(pts[1], side, 0.26, 0.80),
              w_arm_y(0.260, side), w_arm_y(0.195, side)]
        tube(m, pts, rad, region, ws, seg=12, cap=True, outward=(side, 0, 0),
             uv_fn=lambda t, a: uv(region, a * 1.15, 0.15 + 0.7 * t))
        ellipsoid_custom(m, (side * 0.192, 0.404, 0.0), (0.060 * ac + 0.010, 0.047, 0.062 * ac + 0.010),
                         region, w_shoulder((side * 0.192, 0.404, 0.0), side, 0.30, 0.82), lat_seg=6, lon_seg=10)
        # thick rolled cuff: two stacked plaid rolls with a sun-faded knit edge
        ring_tube(m, (side * 0.244, 0.204, 0.0), 0.056 * ac + 0.017, 0.020, region, w_arm_y(0.204, side),
                  axis='y', seg=14, tube_seg=6)
        ring_tube(m, (side * 0.246, 0.184, 0.0), 0.054 * ac + 0.013, 0.010, 'rib', w_arm_y(0.184, side),
                  axis='y', seg=14, tube_seg=4)


def add_dusty_boots7(m, cfg, side, style='work_boots'):
    """Work boots with visible dusty seams along the vamp and shaft."""
    add_shoe(m, side, cfg, style=style)
    lc = cfg['leg_xz']
    cx = side * 0.112
    w = _foot_w(side)
    # dusty vamp seam and toe seam
    for z, y in ((0.112, -0.918), (0.150, -0.916)):
        tube(m, [(cx - 0.050, y, z - 0.012), (cx, y + 0.006, z + 0.008), (cx + 0.050, y, z - 0.012)],
             0.0055, 'rib', w, seg=5, cap=True, outward=(0, 1, 0))
    # pale dust sitting in the seams of the toe cap and heel
    ellipsoid_custom(m, (cx, -0.910, 0.150), (0.048 * lc, 0.010, 0.036), 'rib', w, lat_seg=4, lon_seg=10)
    ellipsoid_custom(m, (cx, -0.924, -0.060), (0.046 * lc, 0.011, 0.028), 'rib', w, lat_seg=4, lon_seg=10)
    # seam rings up the boot shaft
    for by in (-0.660, -0.760):
        ring_tube(m, (side * 0.108, by, 0.0), (0.070 if by > -0.80 else 0.062) * lc + 0.001, 0.0038,
                  'rib', w_leg_y(by, side), axis='y', seg=14, tube_seg=4)
    # loose dust clumps on the welt
    for dx in (-0.045, 0.0, 0.045):
        ellipsoid_custom(m, (cx + dx, -0.938, 0.060), (0.015, 0.007, 0.028), 'rib', w,
                         lat_seg=3, lon_seg=6)


def build_dusty_drifter7(m, cfg):
    tc = cfg['torso_xz']
    add_neck(m, cfg)
    add_torso_shell(m, cfg, region='hoodie', hem=-0.015, seg=16)
    add_collar(m, cfg, region='hoodie', point=0.085, spread=0.090, y=0.478, z=0.104)
    add_rolled_sleeves7(m, cfg, region='hoodie')
    for side in (1, -1):
        add_arm_skin(m, side, cfg, region='skin', y_top=0.200, y_bot=-0.095)
        # sun-worn leather wrist wrap on each forearm
        ring_tube(m, (side * 0.250, -0.040, 0.0), 0.043 * cfg['arm_xz'] + 0.005, 0.010, 'leather',
                  w_arm_y(-0.040, side), axis='y', seg=12, tube_seg=4)
    # chest pockets with buttoned flaps
    for side in (1, -1):
        panel(m, [(side * 0.040 * tc, 0.365, 0.144 * tc), (side * 0.100 * tc, 0.365, 0.136 * tc),
                  (side * 0.100 * tc, 0.300, 0.138 * tc), (side * 0.040 * tc, 0.300, 0.146 * tc)],
              'hoodie', w_torso_y(0.33), double=True)
        box(m, (side * 0.070 * tc, 0.365, 0.147 * tc), (0.064, 0.020, 0.008), 'rib', w_torso_y(0.36))
    # faded work-shirt placket and buttons
    for by in (0.430, 0.370, 0.310, 0.250, 0.190, 0.130):
        ellipsoid_custom(m, (0.0, by, 0.143 * tc), (0.007, 0.007, 0.006), 'metal', w_torso_y(by), lat_seg=3, lon_seg=6)
    add_pelvis_piece(m, cfg, region='denim', style='pants', waist=0.070)
    add_belt(m, cfg, region='leather', y=0.075)
    box(m, (-0.150 * tc, 0.052, 0.090), (0.070, 0.085, 0.050), 'leather', blend((PELVIS, 0.7), (TORSO, 0.3)))
    box(m, (-0.150 * tc, 0.085, 0.118), (0.074, 0.022, 0.024), 'rib', blend((PELVIS, 0.7), (TORSO, 0.3)))
    for side in (1, -1):
        add_leg_tube(m, side, cfg, region='denim', style='pants')
        add_dusty_boots7(m, cfg, side, style='work_boots')
        box(m, (side * 0.182 * cfg['leg_xz'], -0.300, 0.020), (0.030, 0.105, 0.085), 'denim', w_leg_y(-0.30, side))
        box(m, (side * 0.184 * cfg['leg_xz'], -0.262, 0.020), (0.034, 0.024, 0.090), 'rib', w_leg_y(-0.27, side))
        # cargo pocket button
        ellipsoid_custom(m, (side * 0.199 * cfg['leg_xz'], -0.262, 0.030), (0.007, 0.007, 0.007), 'metal',
                         w_leg_y(-0.27, side), lat_seg=3, lon_seg=6)
    add_pack7(m, cfg)
    add_beard(m, cfg, full=True)
    add_hair(m, cfg, 'sidepart')
    add_hand6(m, 1, 'relaxed')
    add_hand6(m, -1, 'relaxed')
    return {'head', 'head_side', 'nose'}


# ================================================================== Jack Crash
def add_holster_closed7(m, cfg):
    """A thigh holster with the flap fastened shut; no weapon grip protrudes."""
    lc = cfg['leg_xz']
    side = -1
    cx = side * 0.108
    w = w_leg_y(-0.28, side)
    # two snug leg straps with metal keepers
    for y, r in ((-0.272, 0.083), (-0.330, 0.080)):
        ring_tube(m, (cx, y, 0.0), r * lc + 0.006, 0.012, 'leather', w_leg_y(y, side), axis='y', seg=14, tube_seg=5)
        box(m, (side * 0.190 * lc, y, 0.0), (0.016, 0.032, 0.066), 'metal', w_leg_y(y, side))
    # drop strap from the belt down the outer thigh
    tube(m, [(side * 0.112, -0.268, 0.062), (side * 0.166 * lc, -0.150, 0.092),
             (side * 0.174 * tc_global(cfg), 0.030, 0.100)], 0.011, 'leather', w, seg=5, cap=True)
    # holster body sits against the outer thigh
    box(m, (side * 0.196 * lc, -0.300, -0.010), (0.046, 0.132, 0.090), 'frame', w)
    box(m, (side * 0.203 * lc, -0.340, -0.004), (0.034, 0.070, 0.072), 'leather', w)
    # closed flap folded over the top and fastened with a brass snap
    box(m, (side * 0.208 * lc, -0.238, -0.006), (0.040, 0.060, 0.104), 'leather', w)
    box(m, (side * 0.222 * lc, -0.238, -0.006), (0.022, 0.048, 0.086), 'leather', w)
    ellipsoid_custom(m, (side * 0.234 * lc, -0.252, 0.012), (0.010, 0.011, 0.011), 'metal', w, lat_seg=4, lon_seg=8)
    box(m, (side * 0.226 * lc, -0.252, 0.036), (0.010, 0.050, 0.024), 'leather', w)
    # small pouch on the back of the belt
    box(m, (0.140, 0.060, 0.080), (0.070, 0.080, 0.045), 'leather', blend((PELVIS, 0.7), (TORSO, 0.3)))
    box(m, (0.140, 0.092, 0.106), (0.074, 0.022, 0.024), 'rib', blend((PELVIS, 0.7), (TORSO, 0.3)))


def tc_global(cfg):
    return cfg['torso_xz']


def add_radio7(m, cfg):
    """Shoulder radio clipped to the left shoulder seam on its own helper."""
    tc = cfg['torso_xz']
    v0 = len(m.pos)
    rx, ry, rz = 0.136, 0.432, 0.108
    w_t = w_torso_y(0.44)
    # dark radio body sitting just in front of the left shoulder
    box(m, (rx, ry, rz), (0.062, 0.088, 0.034), 'frame', w_t)
    box(m, (rx, ry + 0.048, rz), (0.056, 0.014, 0.038), 'frame', w_t)
    # speaker grille: three metal bars on the front face
    for gy in (-0.026, -0.006, 0.014):
        box(m, (rx - 0.006, ry + gy, rz + 0.019), (0.036, 0.007, 0.006), 'metal', w_t)
    # push-to-talk button on the outer edge and a cream channel tab
    box(m, (rx + 0.036, ry - 0.004, rz), (0.016, 0.040, 0.022), 'rib', w_t)
    box(m, (rx - 0.018, ry + 0.036, rz + 0.019), (0.020, 0.010, 0.004), 'tank', w_t)
    # stub antenna and a red transmit light
    tube(m, [(rx + 0.018, ry + 0.056, rz - 0.002), (rx + 0.026, ry + 0.132, rz - 0.012)],
         [0.0065, 0.0040], 'frame', w_t, seg=6, cap=True, outward=(0, 1, 0))
    ellipsoid_custom(m, (rx + 0.024, ry + 0.134, rz - 0.012), (0.007, 0.007, 0.007), 'metal', w_t, lat_seg=3, lon_seg=6)
    ellipsoid_custom(m, (rx - 0.020, ry + 0.054, rz + 0.018), (0.006, 0.006, 0.004), 'rib', w_t, lat_seg=3, lon_seg=6)
    # believable anchor: a leather epaulette tab and metal belt clip over the jacket seam
    box(m, (rx, 0.468, 0.040), (0.050, 0.018, 0.130), 'leather', w_torso_y(0.465))
    box(m, (rx, ry - 0.050, rz - 0.004), (0.038, 0.036, 0.042), 'metal', w_t)
    box(m, (rx, ry - 0.050, rz + 0.018), (0.022, 0.026, 0.010), 'frame', w_t)
    _tag_all(m, v0, 'radio')


def build_jack_crash7(m, cfg):
    tc = cfg['torso_xz']
    add_neck(m, cfg)
    # dark tactical shirt sits just inside the open jacket so it never pokes through
    add_torso_shell(m, cfg, region='tank', hem=0.010, seg=16, scale=0.94)
    # tan sheepskin bomber jacket, open enough to show the dark shirt
    add_torso_shell(m, cfg, region='hoodie', hem=-0.020, gap=0.32, seg=18, flare=0.012)
    # dark shirt placket and buttons in the opening
    tube(m, [(0.0, 0.452, 0.146 * tc), (0.0, 0.320, 0.152 * tc), (0.0, 0.180, 0.146 * tc),
             (0.0, 0.070, 0.140 * tc)], 0.008, 'frame', w_torso_y(0.28), seg=5, cap=True, outward=(0, 0, 1))
    for by in (0.410, 0.350, 0.290, 0.230, 0.165):
        ellipsoid_custom(m, (0.0, by, 0.152 * tc), (0.008, 0.008, 0.006), 'metal', w_torso_y(by), lat_seg=3, lon_seg=6)
    # cream fleece hem band
    _elliptical_band(m, cfg, -0.038, 0.004, 0.214 * tc, 0.152 * tc, 'rib', w_torso_y(0.0), seg=18)
    # thick cream fleece collar wrapped around the shoulders and neck
    for side in (1, -1):
        tube(m, [(side * 0.010, 0.492, 0.086 * tc), (side * 0.075 * tc, 0.482, 0.060 * tc),
                 (side * 0.122 * tc, 0.456, -0.012), (side * 0.082 * tc, 0.462, -0.096)],
             [0.032, 0.036, 0.038, 0.032], 'rib', w_torso_y(0.47), seg=9, cap=True, outward=(side, 0, 1))
        # tan lapel folded back over the fleece edge
        panel(m, [(side * 0.038 * tc, 0.470, 0.104 * tc), (side * 0.122 * tc, 0.438, 0.090 * tc),
                  (side * 0.112 * tc, 0.318, 0.140 * tc), (side * 0.032 * tc, 0.360, 0.142 * tc)],
              'hoodie', w_torso_y(0.40), double=True)
        add_sleeve(m, side, cfg, region='hoodie', kind='long', extra=0.014, cap=True)
        # fleece cuffs
        _cuff(m, cfg, side, region='rib', y=-0.070, r=0.050, tube_r=0.018)
        # subtle zipper track along the jacket's own front edge
        tube(m, [(side * 0.066, 0.448, 0.132 * tc), (side * 0.070, 0.320, 0.140 * tc),
                 (side * 0.074, 0.180, 0.136 * tc), (side * 0.078, 0.030, 0.130 * tc)], 0.0045, 'frame',
             w_torso_y(0.25), seg=5, cap=True, outward=(0, 0, 1))
        # tan sheepskin chest pocket flap with a small brass stud
        box(m, (side * 0.096 * tc, 0.335, 0.137 * tc), (0.050, 0.024, 0.010), 'hoodie', w_torso_y(0.33))
        ellipsoid_custom(m, (side * 0.096 * tc, 0.335, 0.144 * tc), (0.007, 0.007, 0.005), 'metal',
                         w_torso_y(0.33), lat_seg=3, lon_seg=6)
    # dark shirt collar at the neckline, clear between the fleece wings
    add_collar(m, cfg, region='tank', point=0.062, spread=0.064, y=0.486, z=0.092)
    add_pelvis_piece(m, cfg, region='denim', style='pants', waist=0.070)
    add_belt(m, cfg, region='leather', y=0.078)
    # radio anchors on the left shoulder seam
    add_radio7(m, cfg)
    for side in (1, -1):
        add_leg_tube(m, side, cfg, region='denim', style='pants')
        add_shoe(m, side, cfg, style='combat_boots')
        # navy cargo pockets with flaps and snaps
        box(m, (side * 0.184 * cfg['leg_xz'], -0.300, 0.020), (0.032, 0.110, 0.088), 'denim', w_leg_y(-0.30, side))
        box(m, (side * 0.186 * cfg['leg_xz'], -0.262, 0.020), (0.036, 0.028, 0.092), 'rib', w_leg_y(-0.27, side))
        ellipsoid_custom(m, (side * 0.204 * cfg['leg_xz'], -0.262, 0.036), (0.006, 0.006, 0.006), 'metal',
                         w_leg_y(-0.27, side), lat_seg=3, lon_seg=6)
    add_holster_closed7(m, cfg)
    add_hair(m, cfg, 'quiff')
    add_hand6(m, 1, 'relaxed')
    add_hand6(m, -1, 'relaxed')
    return {'head', 'head_side', 'nose'}


# ================================================================== Viper Vale
def add_viper_layers7(m, cfg):
    tc = cfg['torso_xz']
    # dark teal base layer and a brighter teal outer crop shell open at the front
    add_torso_shell(m, cfg, region='tank', hem=0.045, seg=16, scale=0.985)
    add_torso_shell(m, cfg, region='hoodie', hem=0.150, gap=0.30, seg=18)
    # high athletic collar in teal with a pale piping edge
    ring = [
        {'y': 0.505, 'rx': 0.086 * tc, 'rz': 0.086 * tc, 'cz': -0.002, 'w': w_torso_y(0.50)},
        {'y': 0.548, 'rx': 0.072 * tc, 'rz': 0.072 * tc, 'cz': 0.000, 'w': blend((TORSO, 0.6), (HEAD, 0.4))},
    ]
    loft(m, ring, 14, 'hoodie', weights=None)
    ring_tube(m, (0.0, 0.548, 0.0), 0.074 * tc, 0.006, 'rib', w_torso_y(0.52), axis='y', seg=16, tube_seg=4)
    # teal zipper piping down both open edges and around the cropped hem
    for side in (1, -1):
        tube(m, [(side * 0.056, 0.495, 0.090 * tc), (side * 0.070, 0.390, 0.142 * tc),
                 (side * 0.080, 0.255, 0.148 * tc), (side * 0.092, 0.158, 0.140 * tc)],
             0.006, 'rib', w_torso_y(0.32), seg=5, cap=True, outward=(0, 0, 1))
    _elliptical_band(m, cfg, 0.142, 0.160, 0.195 * tc, 0.138 * tc, 'rib', w_torso_y(0.15), seg=18)
    # shoulder panels in dark teal with pale stitching
    for side in (1, -1):
        panel(m, [(side * 0.050 * tc, 0.490, 0.070), (side * 0.145 * tc, 0.462, 0.058),
                  (side * 0.165 * tc, 0.428, -0.010), (side * 0.060 * tc, 0.478, -0.045)],
              'tank', w_torso_y(0.46), double=True)
        tube(m, [(side * 0.052 * tc, 0.488, 0.068), (side * 0.146 * tc, 0.460, 0.056)],
             0.004, 'rib', w_torso_y(0.46), seg=4, cap=True, outward=(0, 0, 1))


def add_viper_gloves7(m, cfg):
    """Fingerless courier gloves: wrist wrap and knuckle guard, fingers bare."""
    ac = cfg['arm_xz']
    for side in (1, -1):
        w = _hand_w(side)
        ring_tube(m, (side * 0.247, -0.128, 0.002), 0.043, 0.014, 'leather', w, axis='y', seg=12, tube_seg=5)
        ring_tube(m, (side * 0.247, -0.128, 0.002), 0.044, 0.004, 'rib', w, axis='y', seg=12, tube_seg=3)
        # padded back-of-hand guard facing outward
        ellipsoid_custom(m, (side * 0.276, -0.198, 0.006), (0.012, 0.032, 0.026), 'leather', w, lat_seg=5, lon_seg=10)
        ellipsoid_custom(m, (side * 0.281, -0.204, 0.006), (0.008, 0.018, 0.016), 'frame', w, lat_seg=4, lon_seg=8)
        # knuckle strap over the fingers' base
        tube(m, [(side * 0.240, -0.226, 0.026), (side * 0.262, -0.226, 0.004), (side * 0.240, -0.226, -0.018)],
             0.008, 'rib', w, seg=5, cap=True, outward=(side, 0, 0))


def add_viper_thigh_rig7(m, cfg):
    """Two snug thigh straps and a belt harness, with no daylight gaps."""
    lc = cfg['leg_xz']
    tc = cfg['torso_xz']
    for side in (1, -1):
        for y, r in ((-0.270, 0.082), (-0.322, 0.079)):
            w = w_leg_y(y, side)
            ring_tube(m, (side * 0.108, y, 0.0), r * lc + 0.004, 0.012, 'leather', w, axis='y', seg=14, tube_seg=5)
            ring_tube(m, (side * 0.108, y, 0.0), r * lc + 0.006, 0.004, 'rib', w, axis='y', seg=14, tube_seg=3)
            # buckle on the outer side
            box(m, (side * 0.194 * lc, y, 0.010), (0.018, 0.030, 0.052), 'metal', w)
        # vertical connector from the thigh rig up to the belt
        tube(m, [(side * 0.145, -0.265, 0.062), (side * 0.166 * lc, -0.130, 0.088),
                 (side * 0.172 * tc, 0.040, 0.105)], 0.011, 'leather',
             w_torso_y(0.05), seg=5, cap=True)
        # compact outer pouch on the right leg, slim card sleeve on the left
        if side < 0:
            box(m, (side * 0.195 * lc, -0.295, 0.010), (0.038, 0.100, 0.078), 'leather', w_leg_y(-0.295, side))
            box(m, (side * 0.198 * lc, -0.252, 0.010), (0.040, 0.026, 0.082), 'rib', w_leg_y(-0.26, side))
            ellipsoid_custom(m, (side * 0.220 * lc, -0.270, 0.020), (0.008, 0.010, 0.010), 'metal',
                             w_leg_y(-0.27, side), lat_seg=3, lon_seg=6)
        else:
            box(m, (side * 0.190 * lc, -0.300, 0.010), (0.028, 0.078, 0.060), 'leather', w_leg_y(-0.30, side))
            box(m, (side * 0.197 * lc, -0.280, 0.010), (0.018, 0.022, 0.050), 'frame', w_leg_y(-0.30, side))


def add_viper_trainers7(m, cfg, side):
    """Flexible low-profile trainers with a split toe and teal flex grooves."""
    lc = cfg['leg_xz']
    add_shoe(m, side, cfg, style='sneakers')
    cx = side * 0.112
    w = _foot_w(side)
    # low flexible sole sidewall
    box(m, (cx, -0.940, 0.055), (0.148, 0.014, 0.286), 'rib', w)
    # split-toe line and two flex grooves across the forefoot
    tube(m, [(cx, -0.890, 0.155), (cx, -0.930, 0.200), (cx, -0.943, 0.238)], 0.0045, 'frame', w,
         seg=4, cap=True, outward=(0, 1, 0))
    for z in (0.035, 0.095, 0.145):
        tube(m, [(cx - 0.060, -0.942, z), (cx, -0.936, z + 0.012), (cx + 0.060, -0.942, z)],
             0.0042, 'frame', w, seg=4, cap=True, outward=(0, 1, 0))
    # teal heel pull tab and ankle wrap
    tube(m, [(cx, -0.892, -0.078), (cx, -0.856, -0.072)], 0.010, 'rib', w, seg=5, cap=True, outward=(0, 0, -1))
    ring_tube(m, (side * 0.108, -0.842, 0.0), 0.050 * lc, 0.011, 'tank', w, axis='y', seg=12, tube_seg=4)
    # side stripes
    for sy in (-0.905, -0.880):
        tube(m, [(cx + side * 0.062, sy, 0.005), (cx + side * 0.064, sy, 0.080)],
             0.005, 'rib', w, seg=4, cap=True, outward=(side, 0, 0))


def build_viper_vale7(m, cfg):
    tc = cfg['torso_xz']
    add_neck(m, cfg)
    add_viper_layers7(m, cfg)
    for side in (1, -1):
        # short outer sleeves with dark teal under-cuffs and pale piping
        add_sleeve(m, side, cfg, region='hoodie', kind='short', extra=0.003, cap=True)
        ring_tube(m, (side * 0.229, 0.250, 0.0), 0.058 * cfg['arm_xz'] + 0.012, 0.007, 'rib',
                  w_arm_y(0.252, side), axis='y', seg=12, tube_seg=4)
        add_arm_skin(m, side, cfg, region='skin', y_top=0.250, y_bot=-0.095)
        ring_tube(m, (side * 0.250, 0.135, 0.0), 0.046 * cfg['arm_xz'] + 0.006, 0.010, 'tank',
                  w_arm_y(0.135, side), axis='y', seg=12, tube_seg=4)
    # fitted dark teal shorts with pale side panels
    add_pelvis_piece(m, cfg, region='denim', style='shorts', waist=0.060)
    for side in (1, -1):
        add_leg_tube(m, side, cfg, region='denim', style='shorts')
        box(m, (side * 0.188 * tc, -0.230, 0.020), (0.016, 0.170, 0.072), 'tank', w_leg_y(-0.23, side))
        tube(m, [(side * 0.198 * tc, -0.160, 0.035), (side * 0.204 * tc, -0.300, 0.035)],
             0.005, 'rib', w_leg_y(-0.23, side), seg=4, cap=True, outward=(side, 0, 0))
        add_leg_skin(m, side, cfg, region='skin', y_top=-0.28, y_bot=-0.885)
        add_viper_trainers7(m, cfg, side)
    # diagonal chest harness, compact pack and secured thigh rig
    add_chest_strap(m, cfg)
    ring_tube(m, (0.0, 0.070, -0.016), 0.192 * tc, 0.012, 'leather', blend((PELVIS, 0.7), (TORSO, 0.3)),
              axis='y', seg=18, tube_seg=4)
    add_viper_thigh_rig7(m, cfg)
    add_backpack(m, cfg, region='tank', strap_region='leather', scale=0.64)
    # compact teal collar clasp on the chest strap
    box(m, (-0.020 * tc, 0.250, 0.156), (0.040, 0.044, 0.016), 'rib', w_torso_y(0.25))
    add_hair(m, cfg, 'ponytail')
    add_viper_gloves7(m, cfg)
    add_hand6(m, 1, 'relaxed')
    add_hand6(m, -1, 'relaxed')
    return {'head', 'head_side', 'nose'}


# ================================================================== Jungle Jinx
def add_leaf_skirt7(m, cfg):
    """Three layered leaf tiers with alternating green panels and midribs."""
    tc = cfg['torso_xz']
    add_pelvis_piece(m, cfg, region='denim', style='shorts', waist=0.06)
    tiers = [
        (0.062, 0.205, 0.190, 0.134, 18, 0.0, 'rib'),
        (0.052, 0.270, 0.204, 0.142, 16, 0.5, 'hoodie'),
        (0.042, 0.335, 0.218, 0.150, 14, 0.0, 'rib'),
    ]
    for ti, (y_top, length, out_r, out_rz, n, phase, region) in enumerate(tiers):
        for i in range(n):
            a = (i + phase + ti * 0.17) / n * 2 * np.pi
            sa, ca = np.sin(a), np.cos(a)
            rx = out_r * tc
            rz = out_rz * tc
            cx = rx * sa
            cz = -0.016 + rz * ca
            width = 0.078 + ti * 0.010
            drop = length * (0.84 + 0.16 * abs(ca))
            if (i + ti) % 3 == 0:
                drop *= 0.88
            tx, tz = -ca, sa
            yb = y_top - ti * 0.006
            p_top_l = (cx - tx * width * 0.5, yb, cz - tz * width * 0.5)
            p_top_r = (cx + tx * width * 0.5, yb, cz + tz * width * 0.5)
            flare = 0.028 + 0.010 * ti
            mid_y = yb - drop * 0.52
            mid_x = cx + sa * flare
            mid_z = cz + ca * flare
            mid_l = (mid_x - tx * width * 0.50, mid_y, mid_z - tz * width * 0.50)
            mid_r = (mid_x + tx * width * 0.50, mid_y, mid_z + tz * width * 0.50)
            tip = (cx + sa * flare * 1.45, yb - drop, cz + ca * flare * 1.45 + 0.008 * ca)
            # weight the lowest layer slightly to the thighs so the skirt moves
            p_th = 0.18 if ti == 0 else (0.10 if ti == 1 else 0.04)
            wgt = blend((PELVIS, 1.0 - p_th - 0.10), (TORSO, 0.10), (THIGH_L, p_th * 0.5), (THIGH_R, p_th * 0.5))
            # alternate the palette between bright rib green and deep hoodie green
            reg = region if (i + ti) % 2 == 0 else ('hoodie' if region == 'rib' else 'rib')
            panel(m, [p_top_l, p_top_r, mid_r, mid_l], reg, wgt, double=True)
            panel(m, [mid_l, mid_r, tip, tip], reg, wgt, double=False)
            tube(m, [(cx, yb, cz + 0.008 * ca), (mid_x, mid_y, mid_z + 0.010 * ca), tip],
                 [0.007, 0.005, 0.0025], 'hoodie' if reg == 'rib' else 'rib', wgt, seg=5, cap=True)
    # vine belt with gold beads at the waist
    ring_tube(m, (0.0, 0.070, -0.016), 0.190 * tc, 0.014, 'leather', blend((PELVIS, 0.8), (TORSO, 0.2)),
              axis='y', seg=20, tube_seg=5)
    for a in np.linspace(0, 2 * np.pi, 12, endpoint=False):
        ellipsoid_custom(m, (0.194 * tc * np.sin(a), 0.078, -0.016 + 0.136 * tc * np.cos(a)),
                         (0.011, 0.011, 0.011), 'metal', blend((PELVIS, 0.8), (TORSO, 0.2)), lat_seg=3, lon_seg=6)
    ellipsoid_custom(m, (0.0, 0.078, 0.128 * tc), (0.030, 0.028, 0.018), 'tank',
                     blend((PELVIS, 0.8), (TORSO, 0.2)), lat_seg=4, lon_seg=8)


def add_lucky_beads7(m, cfg):
    """A readable strand of lucky beads on its own helper so it can tick and swing."""
    tc = cfg['torso_xz']
    v0 = len(m.pos)
    w_b = w_torso_y(0.36)
    # U-shaped path around the neck and down the chest, slightly off-centre
    pts = [
        (0.084 * tc, 0.478, 0.068), (0.070 * tc, 0.442, 0.118), (0.052 * tc, 0.392, 0.146),
        (0.028 * tc, 0.344, 0.158), (-0.004 * tc, 0.306, 0.162), (-0.038 * tc, 0.286, 0.160),
        (-0.070 * tc, 0.302, 0.152), (-0.086 * tc, 0.350, 0.142), (-0.090 * tc, 0.410, 0.126),
        (-0.084 * tc, 0.462, 0.086), (-0.074 * tc, 0.490, 0.030), (0.0, 0.500, -0.020),
        (0.074 * tc, 0.490, 0.030),
    ]
    # cord
    tube(m, pts, 0.0045, 'frame', w_b, seg=5, cap=True, outward=(0, 0, 1))
    # large beads, alternating gold, ivory, green and dark wood
    regs = ['metal', 'tank', 'rib', 'leather']
    n = 17
    for i in range(n):
        u = i / (n - 1)
        # sample the front arc of the path densely
        f = u * 0.86
        k = min(len(pts) - 2, int(f / 0.86 * (len(pts) - 1)))
        local = (f / 0.86 * (len(pts) - 1)) - k
        x = pts[k][0] + (pts[k + 1][0] - pts[k][0]) * local
        y = pts[k][1] + (pts[k + 1][1] - pts[k][1]) * local
        z = pts[k][2] + (pts[k + 1][2] - pts[k][2]) * local
        z += 0.008
        r = 0.0145 + (0.0035 if i in (5, 6, 11) else 0.0)
        ellipsoid_custom(m, (x, y, z), (r, r, r * 0.92), regs[i % len(regs)], w_b, lat_seg=5, lon_seg=8)
    # a larger carved pendant bead at the bottom of the strand
    ellipsoid_custom(m, (-0.004 * tc, 0.284, 0.174), (0.024, 0.028, 0.018), 'metal', w_b, lat_seg=6, lon_seg=10)
    ellipsoid_custom(m, (-0.004 * tc, 0.284, 0.186), (0.012, 0.014, 0.008), 'rib', w_b, lat_seg=4, lon_seg=8)
    _tag_all(m, v0, 'beads')


def add_map7(m, cfg):
    """Original folded hand-drawn map: centre panel with a large arrow, two
    creased leaves on their own helpers, double-sided paper and ink marks."""
    w = w_torso_y(0.30)
    mx, my, mz = MAP_PIVOT
    H = 0.280
    CW = 0.200
    LW = 0.160
    v_center = len(m.pos)
    # centre panel paper (double sided thin box)
    box(m, (mx, my, mz), (CW, H, 0.004), 'tank', w)
    # bold hand-drawn arrow pointing in +x
    box(m, (mx - 0.014, my, mz + 0.004), (0.136, 0.044, 0.004), 'frame', w)
    box(m, (mx - 0.014, my, mz + 0.006), (0.124, 0.032, 0.004), 'rib', w)
    panel(m, [(mx + 0.030, my + 0.058, mz + 0.004), (mx + 0.106, my, mz + 0.004),
              (mx + 0.030, my - 0.058, mz + 0.004), (mx + 0.030, my - 0.058, mz + 0.004)], 'frame', w, double=True)
    panel(m, [(mx + 0.040, my + 0.046, mz + 0.006), (mx + 0.094, my, mz + 0.006),
              (mx + 0.040, my - 0.046, mz + 0.006), (mx + 0.040, my - 0.046, mz + 0.006)], 'rib', w, double=True)
    # dotted trail leading into the arrow
    for k in range(4):
        box(m, (mx - 0.082 + k * 0.015, my - 0.075, mz + 0.004), (0.008, 0.010, 0.003), 'frame', w)
    # hand-drawn X and compass circle in the corners
    for a, b in ((-1, 1), (1, -1)):
        tube(m, [(mx - 0.080 + a * 0.010, my + 0.066 + b * 0.012, mz + 0.005),
                 (mx - 0.080 - a * 0.010, my + 0.066 - b * 0.012, mz + 0.005)],
             0.0042, 'frame', w, seg=4, cap=True, outward=(0, 0, 1))
    ring_tube(m, (mx + 0.070, my - 0.076, mz + 0.004), 0.024, 0.004, 'frame', w, axis='z', seg=14, tube_seg=3)
    tube(m, [(mx + 0.070, my - 0.100, mz + 0.004), (mx + 0.070, my - 0.052, mz + 0.004)],
         0.0035, 'frame', w, seg=4, cap=True)
    tube(m, [(mx + 0.046, my - 0.076, mz + 0.004), (mx + 0.094, my - 0.076, mz + 0.004)],
         0.0035, 'frame', w, seg=4, cap=True)
    # visible vertical creases at both folds
    for sx in (-1, 1):
        box(m, (mx + sx * CW * 0.5, my, mz + 0.005), (0.005, H, 0.003), 'leather', w)
    _tag_all(m, v_center, 'map')

    # left leaf
    v_l = len(m.pos)
    lx = mx - CW * 0.5 - LW * 0.5
    box(m, (lx, my, mz), (LW, H, 0.004), 'tank', w)
    # hand-drawn river and hills on the left leaf
    tube(m, [(lx - 0.050, my + 0.090, mz + 0.004), (lx - 0.020, my + 0.040, mz + 0.004),
             (lx - 0.042, my - 0.010, mz + 0.004), (lx - 0.012, my - 0.075, mz + 0.004),
             (lx - 0.036, my - 0.112, mz + 0.004)], 0.008, 'rib', w, seg=5, cap=True, outward=(0, 0, 1))
    for k, (hx, hy) in enumerate(((-0.034, 0.072), (0.026, 0.095), (0.014, -0.052), (0.042, -0.098))):
        panel(m, [(lx + hx - 0.030, my + hy - 0.018, mz + 0.005), (lx + hx, my + hy + 0.026, mz + 0.005),
                  (lx + hx + 0.030, my + hy - 0.018, mz + 0.005), (lx + hx + 0.030, my + hy - 0.018, mz + 0.005)], 'frame', w, double=True)
        panel(m, [(lx + hx - 0.020, my + hy - 0.014, mz + 0.006), (lx + hx, my + hy + 0.014, mz + 0.006),
                  (lx + hx + 0.020, my + hy - 0.014, mz + 0.006), (lx + hx + 0.020, my + hy - 0.014, mz + 0.006)], 'rib' if k % 2 else 'tank', w, double=True)
    _tag_all(m, v_l, 'mapFoldL')

    # right leaf
    v_r = len(m.pos)
    rx = mx + CW * 0.5 + LW * 0.5
    box(m, (rx, my, mz), (LW, H, 0.004), 'tank', w)
    # dashed path and a bold circle mark on the right leaf
    for k in range(5):
        box(m, (rx - 0.050 + k * 0.024, my + 0.070 - k * 0.028, mz + 0.004), (0.013, 0.008, 0.003), 'frame', w)
    ring_tube(m, (rx + 0.018, my - 0.066, mz + 0.004), 0.030, 0.007, 'rib', w, axis='z', seg=14, tube_seg=4)
    ellipsoid_custom(m, (rx + 0.018, my - 0.066, mz + 0.006), (0.012, 0.012, 0.004), 'metal', w, lat_seg=4, lon_seg=8)
    # a few hand-drawn reeds along the top
    for k in range(4):
        tube(m, [(rx - 0.048 + k * 0.030, my + 0.112, mz + 0.005), (rx - 0.042 + k * 0.030, my + 0.072, mz + 0.005)],
             0.0035, 'frame', w, seg=4, cap=True)
    _tag_all(m, v_r, 'mapFoldR')


def add_brows7(m, cfg):
    """Expressive brows: thick, arched and deliberately uneven for mischief."""
    hx = cfg.get('head_x', 1.0)
    hz = cfg.get('head_z', 1.0)
    w = [(HEAD, 1.0)]
    # character-left brow (viewer right) is lifted in an arch; the other is flatter
    specs = [
        (1, 0.014, [(0.012, 0.682, 0.136), (0.038, 0.700, 0.134), (0.066, 0.690, 0.120), (0.090, 0.674, 0.096)]),
        (-1, 0.004, [(-0.012, 0.682, 0.136), (-0.040, 0.690, 0.134), (-0.068, 0.680, 0.120), (-0.090, 0.666, 0.096)]),
    ]
    for side, lift, pts in specs:
        P = [(x * hx, y + lift, z * (hz / 0.92)) for x, y, z in pts]
        tube(m, P, [0.011, 0.013, 0.011, 0.005], 'hair', w, seg=7, cap=True, outward=(0, 0, 1),
             uv_fn=lambda t, a: uv('hair', a, 0.2 + 0.5 * t))
        # inner brow crease for expression
        tube(m, [(side * 0.016 * hx, 0.690 + lift, 0.136 * (hz / 0.92)),
                 (side * 0.024 * hx, 0.706 + lift, 0.130 * (hz / 0.92))],
             0.0045, 'frame', w, seg=5, cap=True, outward=(0, 0, 1))


def add_jinx_shoulder_leaves7(m, cfg):
    """Layered leaf panels on one shoulder to give her a second readable tier."""
    tc = cfg['torso_xz']
    w_t = w_torso_y(0.45)
    for k, a in enumerate((-0.55, -0.10, 0.35)):
        sx = -1
        base_x = sx * (0.150 + 0.012 * k) * tc
        base_y = 0.462 - 0.012 * k
        base_z = 0.030 * np.cos(a)
        tip = (sx * (0.238 + 0.012 * k) * tc, 0.330 - 0.028 * k, 0.060 + 0.030 * np.sin(a))
        mid = ((base_x + tip[0]) * 0.5, (base_y + tip[1]) * 0.5 + 0.020, (base_z + tip[2]) * 0.5 + 0.016)
        tx, tz = -0.030, 0.028
        panel(m, [(base_x - tx, base_y, base_z - tz), (base_x + tx, base_y, base_z + tz), mid,
                  (mid[0], mid[1] + 0.014, mid[2] + 0.008)], 'rib' if k % 2 == 0 else 'hoodie', w_t, double=True)
        panel(m, [(mid[0], mid[1] + 0.014, mid[2] + 0.008), (mid[0], mid[1] - 0.014, mid[2] - 0.008), tip, tip],
              'rib' if k % 2 == 0 else 'hoodie', w_t, double=False)
        tube(m, [(base_x, base_y, base_z + 0.006), mid, tip], [0.007, 0.005, 0.0025], 'hoodie', w_t, seg=5, cap=True)


def build_jungle_jinx7(m, cfg):
    tc = cfg['torso_xz']
    add_neck(m, cfg)
    # fitted leaf-green crop top with pale trim
    add_torso_shell(m, cfg, region='hoodie', hem=0.165, seg=16)
    add_skirt_shell(m, cfg, region='hoodie', top_y=0.175, hem=0.140, flare=0.004, seg=16)
    _elliptical_band(m, cfg, 0.158, 0.170, 0.192 * tc, 0.134 * tc, 'rib', w_torso_y(0.17), seg=18)
    # shoulder straps
    for side in (1, -1):
        panel(m, [(side * 0.050 * tc, 0.490, 0.085 * tc), (side * 0.098 * tc, 0.452, 0.070 * tc),
                  (side * 0.098 * tc, 0.452, -0.070 * tc), (side * 0.050 * tc, 0.490, -0.060 * tc)],
              'hoodie', w_torso_y(0.45), double=True)
    # bare midriff
    rings = [
        {'y': 0.010, 'rx': 0.184 * tc, 'rz': 0.126 * tc, 'cz': -0.016, 'w': blend((PELVIS, 0.8), (TORSO, 0.2))},
        {'y': 0.070, 'rx': 0.180 * tc, 'rz': 0.124 * tc, 'cz': -0.016, 'w': blend((PELVIS, 0.5), (TORSO, 0.5))},
        {'y': 0.130, 'rx': 0.182 * tc, 'rz': 0.126 * tc, 'cz': -0.016, 'w': blend((PELVIS, 0.25), (TORSO, 0.75))},
        {'y': 0.185, 'rx': 0.188 * tc, 'rz': 0.130 * tc, 'cz': -0.016, 'w': w_torso_y(0.185)},
    ]
    loft(m, rings, 16, 'skin', weights=None, cap_bottom=False, uv_fn=_skin_uvf, superellipse=0.88)
    add_leaf_skirt7(m, cfg)
    add_jinx_shoulder_leaves7(m, cfg)
    # bare arms with connected shoulders and stacked gold arm bands
    for side in (1, -1):
        _shoulder_skin(m, cfg, side)
        add_arm_skin(m, side, cfg, region='skin', y_top=0.400, y_bot=-0.095)
    add_arm_bands(m, cfg, region='metal')
    for side in (1, -1):
        add_leg_skin(m, side, cfg, region='skin', y_top=-0.16, y_bot=-0.885)
        add_shoe(m, side, cfg, style='tall_boots')
        _thigh_band(m, cfg, side, -0.432, region='leather', r=0.076, tube_r=0.010)
        # leaf anklet
        ring_tube(m, (side * 0.108, -0.500, 0.0), 0.068 * cfg['leg_xz'] + 0.004, 0.010, 'rib',
                  w_leg_y(-0.50, side), axis='y', seg=14, tube_seg=4)
    add_lucky_beads7(m, cfg)
    add_map7(m, cfg)
    add_hair(m, cfg, 'curly')
    add_brows7(m, cfg)
    add_hand6(m, 1, 'relaxed')
    add_hand6(m, -1, 'relaxed')
    return {'head', 'head_side', 'nose'}


PHASE7_BUILDERS = {
    'dusty-drifter': build_dusty_drifter7,
    'jack-crash': build_jack_crash7,
    'viper-vale': build_viper_vale7,
    'jungle-jinx': build_jungle_jinx7,
}
