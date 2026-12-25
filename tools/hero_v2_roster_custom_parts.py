"""Custom full-body flyers for Phase 3: Throttle, Bonehead and Chrome Reaper.

These three do not use the Quaternius skin: Throttle is fully suited and
helmeted, Bonehead is a connected skeleton and Chrome Reaper is a plated robot.
All three share the same 11-bone rig and the painted roster atlas.
"""
import numpy as np

from hero_mesh import (
    PELVIS, TORSO, HEAD, ARM_UL, ARM_LL, ARM_UR, ARM_LR,
    THIGH_L, SHIN_L, THIGH_R, SHIN_R, blend,
)
from hero_v2_atlas import uv, uv_eye, uv_frame, uv_body
from hero_v2_parts import (
    loft, ellipsoid_custom, tube, panel, box, disc, ring_tube, spike,
    w_torso_y, w_leg_y, w_arm_y, w_shoulder, w_neck_y,
)
from hero_v2_roster_human_parts import (
    add_neck, _arm_weights, _hand_w, _foot_w, _leg_w, _head_w,
    add_torso_shell, add_pelvis_piece, add_sleeve, add_leg_tube, add_shoe,
    add_belt, add_gloves, add_chest_strap,
)


# ================================================================== THROTTLE
def build_throttle(mesh, cfg):
    tc = cfg['torso_xz']
    ac = cfg['arm_xz']
    lc = cfg['leg_xz']
    add_neck(mesh, cfg)

    # --- padded racing suit torso
    add_torso_shell(mesh, cfg, region='hoodie', hem=-0.040, seg=22, scale=1.015, flare=0.006)
    # chest and back armor pads
    ellipsoid_custom(mesh, (0.0, 0.330, 0.090), (0.155 * tc, 0.115, 0.075), 'hoodie', w_torso_y(0.33),
                     lat_seg=10, lon_seg=18)
    ellipsoid_custom(mesh, (-0.090 * tc, 0.325, 0.125), (0.072, 0.085, 0.036), 'rib', w_torso_y(0.33),
                     lat_seg=7, lon_seg=12)
    # zipper down the centre
    tube(mesh, [(0.0, 0.500, 0.090), (0.0, 0.400, 0.150), (0.0, 0.250, 0.160),
                (0.0, 0.100, 0.148), (0.0, -0.025, 0.142)], 0.010, 'tank', w_torso_y(0.25),
         seg=6, cap=True, outward=(0, 0, 1))
    for by in (0.440, 0.360, 0.280, 0.200, 0.120, 0.040):
        ellipsoid_custom(mesh, (0.0, by, 0.157 * tc + (0.25 - by) * 0.03), (0.012, 0.012, 0.008),
                         'metal', w_torso_y(by), lat_seg=4, lon_seg=6)
    # chest sponsor roundel and number patch
    disc(mesh, (0.075 * tc, 0.340, 0.158), 0.040, 'tank', w_torso_y(0.34), seg=16, axis='z')
    disc(mesh, (0.075 * tc, 0.340, 0.161), 0.030, 'rib', w_torso_y(0.34), seg=14, axis='z')
    box(mesh, (-0.095 * tc, 0.205, 0.150), (0.070, 0.040, 0.010), 'tank', w_torso_y(0.21))
    # rib protectors
    for side in (1, -1):
        for k in range(3):
            box(mesh, (side * (0.155 - k * 0.012) * tc, 0.250 - k * 0.055, 0.055),
                (0.045, 0.040, 0.135), 'rib', w_torso_y(0.22))
    # collar / neck roll
    rings = [
        {'y': 0.482, 'rx': 0.105 * tc, 'rz': 0.098 * tc, 'cz': -0.004, 'w': w_torso_y(0.48)},
        {'y': 0.520, 'rx': 0.080 * tc, 'rz': 0.076 * tc, 'cz': 0.000, 'w': w_neck_y(0.52)},
        {'y': 0.560, 'rx': 0.074 * tc, 'rz': 0.072 * tc, 'cz': 0.000, 'w': w_neck_y(0.56)},
    ]
    loft(mesh, rings, 16, 'tank', weights=None, uv_fn=lambda u, v, r, i: uv('tank', u, v))

    for side in (1, -1):
        # shoulder pads
        ellipsoid_custom(mesh, (side * 0.195, 0.430, 0.0), (0.088, 0.070, 0.090), 'hoodie',
                         blend((TORSO, 0.25), (ARM_UL if side > 0 else ARM_UR, 0.75)),
                         lat_seg=10, lon_seg=16)
        ellipsoid_custom(mesh, (side * 0.205, 0.445, 0.0), (0.062, 0.040, 0.070), 'rib',
                         blend((TORSO, 0.15), (ARM_UL if side > 0 else ARM_UR, 0.85)),
                         lat_seg=6, lon_seg=12)
        # long padded sleeve
        add_sleeve(mesh, side, cfg, region='hoodie', kind='long', extra=0.012, cap=True)
        # upper-arm stripe
        tube(mesh, [(side * 0.198, 0.400, 0.062), (side * 0.222, 0.310, 0.070),
                    (side * 0.240, 0.220, 0.064)], 0.012, 'rib', w_arm_y(0.29, side), seg=7, cap=True, outward=(side, 0, 1))
        # elbow protection: hard cap and strap
        ey = 0.130
        ex = side * 0.250
        ellipsoid_custom(mesh, (ex + side * 0.004, ey, -0.040), (0.062, 0.062, 0.045), 'leather', w_arm_y(ey, side),
                         lat_seg=9, lon_seg=14)
        ellipsoid_custom(mesh, (ex + side * 0.006, ey, -0.062), (0.048, 0.048, 0.028), 'tank', w_arm_y(ey, side),
                         lat_seg=7, lon_seg=12)
        for dy in (-0.042, 0.042):
            ring_tube(mesh, (ex, ey + dy, 0.0), 0.056 * ac + 0.016, 0.010, 'leather', w_arm_y(ey + dy, side), axis='y', seg=16, tube_seg=5)
        # forearm guard
        ellipsoid_custom(mesh, (ex, -0.015, 0.035), (0.050, 0.100, 0.028), 'hoodie', w_arm_y(-0.015, side),
                         lat_seg=8, lon_seg=12)
        tube(mesh, [(ex, -0.090, 0.055), (ex, 0.050, 0.055)], 0.009, 'tank', w_arm_y(-0.02, side), seg=6, cap=True, outward=(0, 0, 1))
        # cuff
        ring_tube(mesh, (ex, -0.092, 0.0), 0.050 * ac + 0.014, 0.012, 'tank', w_arm_y(-0.092, side), axis='y', seg=16, tube_seg=5)

    # black racing gloves with fingers
    add_gloves(mesh, cfg, region='leather', scale=1.06, fingers=True)
    for side in (1, -1):
        for i in range(4):
            dx = (i - 1.5) * 0.024
            ellipsoid_custom(mesh, (side * 0.250 + dx, -0.322, 0.043), (0.012, 0.016, 0.012), 'tank', _hand_w(side), lat_seg=4, lon_seg=6)

    # trousers / racing pants
    add_pelvis_piece(mesh, cfg, region='denim', style='pants', waist=0.070)
    add_belt(mesh, cfg, region='leather', y=0.072, buckle='metal')
    for side in (1, -1):
        add_leg_tube(mesh, side, cfg, region='denim', style='pants', extra=0.006)
        # thigh stripe and knee protection
        tube(mesh, [(side * 0.170 * lc, -0.180, 0.050), (side * 0.176 * lc, -0.360, 0.052)], 0.014, 'rib',
             w_leg_y(-0.27, side), seg=7, cap=True, outward=(side, 0, 1))
        ky = -0.480
        ellipsoid_custom(mesh, (side * 0.108, ky, 0.060), (0.070, 0.072, 0.036), 'leather', w_leg_y(ky, side),
                         lat_seg=9, lon_seg=14)
        ellipsoid_custom(mesh, (side * 0.108, ky, 0.084), (0.054, 0.054, 0.024), 'tank', w_leg_y(ky, side),
                         lat_seg=7, lon_seg=12)
        # knee slider puck
        disc(mesh, (side * 0.108, ky, 0.108), 0.024, 'rib', w_leg_y(ky, side), seg=14, axis='z')
        # shin guard plate
        ellipsoid_custom(mesh, (side * 0.108, -0.680, 0.058), (0.052, 0.115, 0.026), 'hoodie', w_leg_y(-0.68, side),
                         lat_seg=8, lon_seg=12)
        # racing boots
        add_shoe(mesh, side, cfg, style='racing_boots')
        for by in (-0.540, -0.630, -0.730):
            ring_tube(mesh, (side * 0.110, by, 0.0), 0.074 * lc + 0.004, 0.008, 'tank', w_leg_y(by, side), axis='y', seg=16, tube_seg=4)
            box(mesh, (side * 0.110 + side * 0.070 * lc, by, 0.020), (0.028, 0.024, 0.040), 'metal', w_leg_y(by, side))
        # toe slider
        tube(mesh, [(side * 0.112 - 0.045, -0.906, 0.155), (side * 0.112 + 0.045, -0.906, 0.155)],
             0.016, 'tank', _foot_w(side), seg=8, cap=True, outward=(0, 0, 1))

    # --- full-face helmet
    hcx, hcy, hcz = 0.0, 0.665, 0.010
    ellipsoid_custom(mesh, (hcx, hcy, hcz), (0.128, 0.152, 0.146), 'hoodie', _head_w(), lat_seg=16, lon_seg=28)
    # rear lower neck skirt of the helmet
    ellipsoid_custom(mesh, (hcx, 0.565, -0.020), (0.104, 0.056, 0.116), 'hoodie', _head_w(), lat_seg=8, lon_seg=18)
    # top white racing stripe over the crown
    tube(mesh, [(0.0, 0.735, 0.140), (0.0, 0.800, 0.090), (0.0, 0.826, 0.010),
                (0.0, 0.800, -0.090), (0.0, 0.745, -0.140)], 0.024, 'rib', _head_w(), seg=8, cap=True, outward=(0, 1, 0))
    for sx in (-0.034, 0.034):
        tube(mesh, [(sx, 0.742, 0.136), (sx, 0.806, 0.088), (sx, 0.832, 0.010),
                    (sx, 0.806, -0.086), (sx, 0.752, -0.138)], 0.011, 'rib', _head_w(), seg=6, cap=True, outward=(0, 1, 0))
    # smoked visor (curved band across the face opening)
    ellipsoid_custom(mesh, (hcx, hcy + 0.022, hcz + 0.004), (0.132, 0.084, 0.151), 'frame', _head_w(),
                     lat_seg=10, lon_seg=20, lat_range=(-0.40, 0.40), lon_range=(-1.02, 1.02))
    # visor rim / eyeport gasket
    rim_pts = []
    for a in np.linspace(-0.98, 0.98, 13):
        rim_pts.append((np.sin(a) * 0.132, hcy + 0.022 + 0.070, hcz + 0.004 + np.cos(a) * 0.150))
    for a in np.linspace(0.98, -0.98, 13):
        rim_pts.append((np.sin(a) * 0.128, hcy + 0.022 - 0.074, hcz + 0.004 + np.cos(a) * 0.146))
    tube(mesh, rim_pts, 0.009, 'leather', _head_w(), seg=7, closed=True, cap=False)
    # chin bar
    ellipsoid_custom(mesh, (0.0, 0.566, 0.092), (0.106, 0.058, 0.090), 'leather', _head_w(), lat_seg=10, lon_seg=18)
    ellipsoid_custom(mesh, (0.0, 0.556, 0.148), (0.070, 0.026, 0.030), 'hoodie', _head_w(), lat_seg=7, lon_seg=12)
    # chin vents
    for vx in (-0.036, 0.0, 0.036):
        box(mesh, (vx, 0.590, 0.168), (0.024, 0.030, 0.018), 'frame', _head_w())
    # top vents
    box(mesh, (0.0, 0.790, 0.078), (0.042, 0.018, 0.070), 'frame', _head_w())
    # side pivots and stripe
    for side in (1, -1):
        disc(mesh, (side * 0.122, 0.655, 0.000), 0.040, 'metal', _head_w(), seg=18, axis='x')
        disc(mesh, (side * 0.126, 0.655, 0.000), 0.026, 'hoodie', _head_w(), seg=16, axis='x')
        ellipsoid_custom(mesh, (side * 0.130, 0.655, 0.000), (0.010, 0.010, 0.010), 'tank', _head_w(), lat_seg=4, lon_seg=6)
        # side spoiler
        panel(mesh, [(side * 0.095, 0.720, -0.108), (side * 0.112, 0.720, -0.090),
                     (side * 0.116, 0.760, -0.138), (side * 0.096, 0.760, -0.160)], 'tank', _head_w(), double=True)
    # rear spoiler wing
    box(mesh, (0.0, 0.760, -0.150), (0.210, 0.022, 0.070), 'tank', _head_w())
    for side in (1, -1):
        panel(mesh, [(side * 0.070, 0.720, -0.132), (side * 0.080, 0.720, -0.148),
                     (side * 0.090, 0.758, -0.150), (side * 0.070, 0.758, -0.150)], 'tank', _head_w(), double=True)
    # small racing rescue arrow on the forehead
    panel(mesh, [(-0.030, 0.758, 0.150), (0.0, 0.752, 0.160), (0.030, 0.758, 0.150),
                 (0.0, 0.774, 0.148)], 'tank', _head_w(), double=True)
    return set()


# ================================================================== BONEHEAD
def _bone_tube(mesh, pts, radii, region, weights, seg=7, cap=True, outward=None, uvfn=None):
    fn = uvfn or (lambda t, a: uv(region, a, t))
    tube(mesh, pts, radii, region, weights, seg=seg, cap=cap, outward=outward, uv_fn=fn)


def build_bonehead(mesh, cfg):
    tw = [(TORSO, 1.0)]
    pw = [(PELVIS, 1.0)]
    hw = [(HEAD, 1.0)]
    neckw = blend((TORSO, 0.5), (HEAD, 0.5))

    # ---------------- skull
    ellipsoid_custom(mesh, (0.0, 0.700, -0.010), (0.094, 0.090, 0.108), 'tank', hw, lat_seg=11, lon_seg=18)
    ellipsoid_custom(mesh, (0.0, 0.652, 0.022), (0.088, 0.072, 0.098), 'tank', hw, lat_seg=9, lon_seg=16)
    # brow ridge
    _bone_tube(mesh, [(-0.076, 0.676, 0.078), (-0.042, 0.684, 0.104), (0.0, 0.678, 0.114),
                      (0.042, 0.684, 0.104), (0.076, 0.676, 0.078)], [0.016, 0.018, 0.015, 0.018, 0.016], 'tank', hw, seg=8, outward=(0, 1, 1))
    # dark eye sockets with bone rims
    for side in (1, -1):
        ex, ey, ez = side * 0.040, 0.650, 0.108
        ring_tube(mesh, (ex, ey, ez), 0.030, 0.008, 'tank', hw, axis='z', seg=16, tube_seg=6)
        disc(mesh, (ex, ey, ez - 0.002), 0.025, 'frame', hw, seg=16, axis='z')
        # cheekbone
        ellipsoid_custom(mesh, (side * 0.070, 0.625, 0.070), (0.032, 0.018, 0.045), 'tank', hw, lat_seg=7, lon_seg=12)
    # nasal aperture
    panel(mesh, [(-0.018, 0.632, 0.120), (0.0, 0.640, 0.120), (0.018, 0.632, 0.120), (0.0, 0.594, 0.126)], 'frame', hw, double=True)
    _bone_tube(mesh, [(0.0, 0.634, 0.122), (0.0, 0.612, 0.126)], [0.010, 0.004], 'tank', hw, seg=6, outward=(0, 0, 1))
    # upper jaw / maxilla
    ellipsoid_custom(mesh, (0.0, 0.592, 0.072), (0.060, 0.034, 0.060), 'tank', hw, lat_seg=9, lon_seg=16)
    # upper teeth
    for i in range(8):
        x = (-0.048 + i * 0.0137)
        box(mesh, (x, 0.566, 0.124 - abs(x) * 0.30), (0.0115, 0.024, 0.012), 'rib' if i in (2,) else 'tank', hw)
    # lower jaw U with chin and joints
    jaw = [(-0.084, 0.610, 0.020), (-0.076, 0.574, 0.056), (-0.055, 0.544, 0.096),
           (0.0, 0.530, 0.114), (0.055, 0.544, 0.096), (0.076, 0.574, 0.056), (0.084, 0.610, 0.020)]
    _bone_tube(mesh, jaw, [0.017, 0.017, 0.018, 0.020, 0.018, 0.017, 0.017], 'tank', hw, seg=9, outward=(0, 0, 1))
    for side in (1, -1):
        ellipsoid_custom(mesh, (side * 0.086, 0.612, 0.018), (0.018, 0.026, 0.018), 'tank', hw, lat_seg=5, lon_seg=8)
        # lower teeth
        for i in range(4):
            x = side * (0.014 + i * 0.013)
            box(mesh, (x, 0.554, 0.114 - abs(x) * 0.28), (0.011, 0.020, 0.012), 'tank', hw)
    # gold tooth

    # ---------------- connected spine (cervical -> thoracic -> lumbar -> sacrum)
    # cervical 7
    for k in range(7):
        y = 0.555 - k * 0.021
        z = -0.060 - k * 0.004
        w = blend((TORSO, 0.35 + k * 0.04), (HEAD, 0.65 - k * 0.04))
        ellipsoid_custom(mesh, (0.0, y, z), (0.030, 0.012, 0.028), 'tank', w, lat_seg=5, lon_seg=8)
        _bone_tube(mesh, [(0.0, y, z - 0.024), (0.0, y - 0.004, z - 0.052)], [0.009, 0.004], 'rib', w, seg=5)
    # thoracic 12
    for k in range(12):
        y = 0.405 - k * 0.027
        z = -0.086 + k * 0.003
        w = w_torso_y(y)
        ellipsoid_custom(mesh, (0.0, y, z), (0.034, 0.014, 0.032), 'tank', w, lat_seg=5, lon_seg=8)
        _bone_tube(mesh, [(0.0, y, z - 0.028), (0.0, y - 0.006, z - 0.062)], [0.011, 0.004], 'rib', w, seg=5)
    # lumbar 5 (larger bodies)
    for k in range(5):
        y = 0.080 - k * 0.030
        z = -0.064
        w = w_torso_y(y)
        ellipsoid_custom(mesh, (0.0, y, z), (0.042, 0.017, 0.038), 'tank', w, lat_seg=5, lon_seg=9)
        _bone_tube(mesh, [(0.0, y, z - 0.034), (0.0, y - 0.008, z - 0.070)], [0.012, 0.005], 'rib', w, seg=5)
    # sacrum
    ellipsoid_custom(mesh, (0.0, -0.040, -0.050), (0.058, 0.065, 0.034), 'tank', pw, lat_seg=8, lon_seg=12)

    # ---------------- rib cage (7 pairs) + sternum + clavicles + scapulae
    rib_ys = [0.390, 0.362, 0.334, 0.306, 0.278, 0.250, 0.224]
    rib_w = [0.106, 0.130, 0.147, 0.152, 0.144, 0.126, 0.104]
    for k, (y, width) in enumerate(zip(rib_ys, rib_w)):
        for side in (1, -1):
            pts = [(side * 0.026, y + 0.012, -0.078), (side * 0.070, y + 0.010, -0.062),
                   (side * (width * 0.72), y + 0.004, -0.024), (side * width, y - 0.010, 0.030),
                   (side * (width * 0.86), y - 0.026, 0.082), (side * 0.052, y - 0.034, 0.104),
                   (side * 0.022, y - 0.036, 0.110)]
            ws = [w_torso_y(y)] * len(pts)
            _bone_tube(mesh, pts, [0.010, 0.010, 0.011, 0.011, 0.011, 0.010, 0.009], 'tank', ws, seg=6, outward=(side, 0, 1))
            # costal cartilage reaching the sternum
            _bone_tube(mesh, [(side * 0.052, y - 0.034, 0.104), (side * 0.022, y - 0.036, 0.110)],
                       [0.009, 0.008], 'rib', ws, seg=5)
    # sternum
    ellipsoid_custom(mesh, (0.0, 0.315, 0.112), (0.024, 0.095, 0.018), 'tank', tw, lat_seg=8, lon_seg=12)
    ellipsoid_custom(mesh, (0.0, 0.420, 0.108), (0.032, 0.020, 0.018), 'tank', tw, lat_seg=5, lon_seg=10)
    # clavicles and shoulder sockets
    for side in (1, -1):
        _bone_tube(mesh, [(side * 0.014, 0.432, 0.102), (side * 0.075, 0.444, 0.086),
                          (side * 0.145, 0.438, 0.046), (side * 0.190, 0.428, 0.004)],
                   [0.011, 0.012, 0.012, 0.015], 'tank', tw, seg=7, outward=(0, 1, 0))
        ellipsoid_custom(mesh, (side * 0.150, 0.345, -0.096), (0.056, 0.075, 0.018), 'rib', tw, lat_seg=7, lon_seg=12)

    # ---------------- pelvis
    for side in (1, -1):
        # iliac crest wing
        pt = [(side * 0.036, 0.050, -0.054), (side * 0.098, 0.072, -0.034),
              (side * 0.146, 0.040, 0.000), (side * 0.128, -0.016, 0.048),
              (side * 0.064, -0.042, 0.072), (side * 0.020, -0.052, 0.076)]
        _bone_tube(mesh, pt, [0.020, 0.024, 0.024, 0.022, 0.020, 0.018], 'tank', pw, seg=8, outward=(side, 0, 1))
        ellipsoid_custom(mesh, (side * 0.100, 0.020, 0.006), (0.036, 0.046, 0.052), 'tank', pw, lat_seg=8, lon_seg=14)
        # hip socket
        ellipsoid_custom(mesh, (side * 0.112, -0.070, 0.000), (0.044, 0.044, 0.046), 'rib', pw, lat_seg=8, lon_seg=14)
    # pubic arch and sacrum link
    _bone_tube(mesh, [(-0.060, -0.060, 0.062), (-0.030, -0.082, 0.080), (0.0, -0.088, 0.084),
                      (0.030, -0.082, 0.080), (0.060, -0.060, 0.062)], [0.016, 0.016, 0.018, 0.016, 0.016], 'tank', pw, seg=7, outward=(0, 0, 1))

    # ---------------- arms
    for side in (1, -1):
        wu = ARM_UL if side > 0 else ARM_UR
        wl = ARM_LL if side > 0 else ARM_LR
        arm_r = 'rib' if side > 0 else 'tank'  # left arm bone is yellowed
        sh = (side * 0.192, 0.426, 0.0)
        el = (side * 0.250, 0.130, 0.0)
        wr = (side * 0.250, -0.105, 0.0)
        # shoulder ball
        ellipsoid_custom(mesh, sh, (0.045, 0.045, 0.045), 'tank', [(wu, 1.0)], lat_seg=8, lon_seg=14)
        # humerus
        _bone_tube(mesh, [sh, (side * 0.216, 0.300, 0.0), (side * 0.236, 0.200, 0.0), el],
                   [0.031, 0.024, 0.022, 0.029], arm_r, [(wu, 1.0)], seg=9, outward=(side, 0, 0))
        # elbow joint
        ellipsoid_custom(mesh, el, (0.033, 0.036, 0.036), 'tank', blend((wu, 0.5), (wl, 0.5)), lat_seg=8, lon_seg=12)
        # radius and ulna (two bones)
        for off, rad in ((-0.016, 0.020), (0.016, 0.016)):
            pts = [(el[0] + off, el[1] - 0.010, 0.004), (side * (0.250 + off * 0.7), 0.030, 0.010),
                   (wr[0] + off * 0.8, wr[1] + 0.025, 0.008), (wr[0] + off * 0.6, wr[1], 0.004)]
            _bone_tube(mesh, pts, [rad, rad * 0.82, rad * 0.78, rad * 1.05], arm_r, [(wl, 1.0)], seg=7, outward=(side, 0, 0))
        # wrist carpals
        for k in range(4):
            cx = side * 0.250 + (k - 1.5) * 0.016
            ellipsoid_custom(mesh, (cx, -0.118, 0.006 + (k % 2) * 0.012), (0.010, 0.012, 0.010), 'tank', [(wl, 1.0)],
                             lat_seg=4, lon_seg=7)
        # metacarpals and finger chains
        finger_specs = [
            (-0.032, -0.030, 0.021, 0.0),
            (-0.018, -0.010, 0.023, 0.0),
            (-0.004, 0.006, 0.024, 0.0),
            (0.011, 0.022, 0.023, 0.0),
            (0.031, 0.044, 0.021, None),
        ]
        for fi, (dx0, dx1, length, _) in enumerate(finger_specs):
            if fi == 4:
                # thumb on the inner side
                base = (side * 0.226, -0.150, 0.024)
                p1 = (side * 0.202, -0.200, 0.050)
                p2 = (side * 0.196, -0.235, 0.066)
                p3 = (side * 0.200, -0.262, 0.060)
                _bone_tube(mesh, [base, p1, p2, p3], [0.012, 0.010, 0.009, 0.007], 'tank', [(wl, 1.0)], seg=6)
                for p in (p1, p2, p3):
                    ellipsoid_custom(mesh, p, (0.010, 0.010, 0.010), 'rib', [(wl, 1.0)], lat_seg=4, lon_seg=6)
                continue
            base = (side * 0.250 + dx0, -0.128, 0.012 + (fi - 1.5) * 0.004)
            knuck = (side * 0.250 + dx1, -0.196 - fi * 0.004, 0.020)
            mid = (side * 0.250 + dx1 * 1.15, -0.245 - fi * 0.004, 0.046)
            tip = (side * 0.250 + dx1 * 1.2, -0.286 - fi * 0.003, 0.066)
            # metacarpal
            _bone_tube(mesh, [base, knuck], [0.010, 0.011], 'tank', [(wl, 1.0)], seg=6)
            # phalanges
            _bone_tube(mesh, [knuck, mid], [0.010, 0.009], 'tank', [(wl, 1.0)], seg=6)
            _bone_tube(mesh, [mid, tip], [0.008, 0.005], 'tank', [(wl, 1.0)], seg=6)
            for p, rr in ((knuck, 0.012), (mid, 0.010)):
                ellipsoid_custom(mesh, p, (rr, rr, rr), 'rib', [(wl, 1.0)], lat_seg=4, lon_seg=6)

    # ---------------- legs
    for side in (1, -1):
        wt = THIGH_L if side > 0 else THIGH_R
        ws = SHIN_L if side > 0 else SHIN_R
        hip = (side * 0.112, -0.080, 0.0)
        knee = (side * 0.110, -0.475, 0.0)
        ank = (side * 0.110, -0.858, 0.0)
        # femur with hip ball and condyles
        _bone_tube(mesh, [hip, (side * 0.112, -0.200, 0.006), (side * 0.112, -0.350, 0.006), knee],
                   [0.034, 0.028, 0.026, 0.034], 'tank', [(wt, 1.0)], seg=9, outward=(side, 0, 0))
        ellipsoid_custom(mesh, knee, (0.042, 0.046, 0.044), 'rib', blend((wt, 0.5), (ws, 0.5)), lat_seg=8, lon_seg=14)
        # patella
        ellipsoid_custom(mesh, (side * 0.110, -0.470, 0.054), (0.030, 0.036, 0.018), 'tank', blend((wt, 0.5), (ws, 0.5)), lat_seg=6, lon_seg=10)
        # tibia (thick) and fibula (thin)
        _bone_tube(mesh, [(side * 0.102, -0.490, 0.012), (side * 0.102, -0.660, 0.018), (side * 0.106, -0.850, 0.006)],
                   [0.030, 0.021, 0.026], 'tank', [(ws, 1.0)], seg=9, outward=(side, 0, 0))
        _bone_tube(mesh, [(side * 0.130, -0.500, -0.004), (side * 0.132, -0.680, 0.002), (side * 0.134, -0.848, -0.002)],
                   [0.013, 0.010, 0.014], 'rib', [(ws, 1.0)], seg=7, outward=(side, 0, 0))
        # ankle
        ellipsoid_custom(mesh, (side * 0.110, -0.862, 0.006), (0.034, 0.028, 0.036), 'tank', [(ws, 1.0)], lat_seg=7, lon_seg=12)
        # heel / tarsals
        ellipsoid_custom(mesh, (side * 0.110, -0.908, -0.022), (0.036, 0.036, 0.040), 'tank', [(ws, 1.0)], lat_seg=7, lon_seg=12)
        for k in range(3):
            ellipsoid_custom(mesh, (side * (0.092 + k * 0.016), -0.912, 0.026), (0.014, 0.016, 0.018), 'rib', [(ws, 1.0)], lat_seg=4, lon_seg=7)
        # metatarsals and toes
        for t in range(5):
            tx = (t - 2) * 0.017
            base = (side * 0.110 + tx, -0.916, 0.036)
            ball = (side * 0.110 + tx * 1.15, -0.940, 0.112 + (2 - abs(t - 2)) * 0.006)
            tip = (side * 0.110 + tx * 1.2, -0.947, 0.150 + (2 - abs(t - 2)) * 0.006)
            _bone_tube(mesh, [base, ball], [0.011, 0.012], 'tank', [(ws, 1.0)], seg=6)
            _bone_tube(mesh, [ball, tip], [0.010, 0.007], 'tank', [(ws, 1.0)], seg=6)
            ellipsoid_custom(mesh, ball, (0.012, 0.011, 0.011), 'rib', [(ws, 1.0)], lat_seg=4, lon_seg=6)

    # ---------------- bow tie at the neck
    add_bow_tie_bone(mesh)
    return set()


def add_bow_tie_bone(mesh):
    w = w_torso_y(0.44)
    z = 0.072
    y = 0.482
    for side in (1, -1):
        panel(mesh, [(0.0, y, z + 0.024), (side * 0.074, y + 0.036, z - 0.010),
                     (side * 0.082, y, z - 0.022), (side * 0.074, y - 0.036, z - 0.010)],
              'leather', w, double=True)
    ellipsoid_custom(mesh, (0.0, y, z + 0.026), (0.020, 0.020, 0.020), 'leather', w, lat_seg=5, lon_seg=8)


# ================================================================== CHROME REAPER
def _robot_tube(mesh, pts, radii, region, weights, seg=9, cap=True, outward=None):
    tube(mesh, pts, radii, region, weights, seg=seg, cap=cap, outward=outward,
         uv_fn=lambda t, a: uv(region, a, t))


def build_chrome_reaper(mesh, cfg):
    hw = [(HEAD, 1.0)]
    pw = [(PELVIS, 1.0)]

    # ---------------- head
    ellipsoid_custom(mesh, (0.0, 0.688, -0.010), (0.090, 0.096, 0.104), 'tank', hw, lat_seg=8, lon_seg=12)
    # brow armor and face plate
    ellipsoid_custom(mesh, (0.0, 0.668, 0.052), (0.086, 0.070, 0.072), 'hoodie', hw, lat_seg=6, lon_seg=11)
    box(mesh, (0.0, 0.710, 0.072), (0.138, 0.022, 0.044), 'metal', hw)
    # glowing sensor eyes in dark sockets
    for side in (1, -1):
        ex, ey, ez = side * 0.040, 0.668, 0.108
        disc(mesh, (ex, ey, ez), 0.032, 'frame', hw, seg=18, axis='z')
        disc(mesh, (ex, ey, ez + 0.003), 0.020, 'eyes', hw, seg=16, axis='z')
        ring_tube(mesh, (ex, ey, ez + 0.004), 0.024, 0.006, 'metal', hw, axis='z', seg=18, tube_seg=6)
        # cheek plate
        ellipsoid_custom(mesh, (side * 0.068, 0.625, 0.064), (0.028, 0.034, 0.042), 'metal', hw, lat_seg=7, lon_seg=10)
        # ear sensor disc
        disc(mesh, (side * 0.106, 0.668, -0.006), 0.032, 'metal', hw, seg=16, axis='x')
        disc(mesh, (side * 0.110, 0.668, -0.006), 0.020, 'rib', hw, seg=14, axis='x')
        ellipsoid_custom(mesh, (side * 0.115, 0.668, -0.006), (0.010, 0.010, 0.010), 'tank', hw, lat_seg=4, lon_seg=6)
    # jaw grille with vertical bars
    box(mesh, (0.0, 0.598, 0.086), (0.124, 0.052, 0.066), 'leather', hw)
    for k in range(7):
        box(mesh, (-0.048 + k * 0.016, 0.598, 0.122), (0.008, 0.040, 0.014), 'metal', hw)
    # central brow sensor
    ellipsoid_custom(mesh, (0.0, 0.690, 0.104), (0.020, 0.016, 0.022), 'rib', hw, lat_seg=6, lon_seg=10)
    disc(mesh, (0.0, 0.690, 0.122), 0.010, 'eyes', hw, seg=10, axis='z')
    # antenna
    _robot_tube(mesh, [(0.080, 0.756, -0.010), (0.100, 0.820, -0.020), (0.102, 0.862, -0.024)],
                [0.008, 0.006, 0.004], 'metal', hw, seg=6)
    ellipsoid_custom(mesh, (0.102, 0.866, -0.024), (0.012, 0.012, 0.012), 'eyes', hw, lat_seg=5, lon_seg=8)
    # cranial crest
    _robot_tube(mesh, [(-0.060, 0.772, 0.040), (0.0, 0.790, 0.048), (0.060, 0.772, 0.040)],
                [0.014, 0.018, 0.014], 'hoodie', hw, seg=7, outward=(0, 1, 0))

    # ---------------- neck (ribbed tubes)
    for k in range(4):
        y = 0.545 + k * 0.030
        ellipsoid_custom(mesh, (0.0, y, -0.006), (0.054 - k * 0.004, 0.016, 0.048 - k * 0.003), 'leather',
                         blend((TORSO, 0.75 - k * 0.15), (HEAD, 0.25 + k * 0.15)), lat_seg=5, lon_seg=12)
    for side in (1, -1):
        _robot_tube(mesh, [(side * 0.036, 0.545, 0.028), (side * 0.034, 0.630, 0.022)], 0.010, 'metal', w_neck_y(0.59), seg=6)

    # ---------------- torso armor
    rings = [
        {'y': 0.060, 'rx': 0.190, 'rz': 0.130, 'cz': -0.016, 'w': w_torso_y(0.060)},
        {'y': 0.140, 'rx': 0.186, 'rz': 0.130, 'cz': -0.016, 'w': w_torso_y(0.140)},
        {'y': 0.230, 'rx': 0.200, 'rz': 0.138, 'cz': -0.014, 'w': w_torso_y(0.230)},
        {'y': 0.340, 'rx': 0.218, 'rz': 0.146, 'cz': -0.014, 'w': w_torso_y(0.340)},
        {'y': 0.430, 'rx': 0.214, 'rz': 0.136, 'cz': -0.014, 'w': w_torso_y(0.430)},
        {'y': 0.490, 'rx': 0.140, 'rz': 0.110, 'cz': -0.010, 'w': w_torso_y(0.490)},
    ]
    loft(mesh, rings, 16, 'hoodie', weights=None, superellipse=0.80,
         uv_fn=lambda u, v, r, i: uv('hoodie', u, v))
    # chest plates
    for side in (1, -1):
        ellipsoid_custom(mesh, (side * 0.112, 0.352, 0.098), (0.086, 0.086, 0.060), 'tank', w_torso_y(0.35), lat_seg=7, lon_seg=11)
        # abdominal rib bands
        for k in range(3):
            box(mesh, (side * 0.062, 0.200 - k * 0.042, 0.124), (0.100, 0.032, 0.036), 'rib', w_torso_y(0.20 - k * 0.04))
    # central reactor core bezel and glow
    cy = 0.300
    ring_tube(mesh, (0.0, cy, 0.140), 0.056, 0.016, 'metal', w_torso_y(cy), axis='z', seg=22, tube_seg=7)
    disc(mesh, (0.0, cy, 0.144), 0.048, 'frame', w_torso_y(cy), seg=20, axis='z')
    disc(mesh, (0.0, cy, 0.147), 0.032, 'eyes', w_torso_y(cy), seg=18, axis='z')
    ring_tube(mesh, (0.0, cy, 0.148), 0.038, 0.005, 'tank', w_torso_y(cy), axis='z', seg=20, tube_seg=5)
    # side vents
    for side in (1, -1):
        for k in range(4):
            box(mesh, (side * 0.196, 0.315 - k * 0.030, 0.030), (0.024, 0.016, 0.086), 'leather', w_torso_y(0.28))
        # shoulder joint base
        ellipsoid_custom(mesh, (side * 0.208, 0.424, 0.0), (0.058, 0.058, 0.060), 'leather', w_torso_y(0.43), lat_seg=7, lon_seg=11)
    # back power pack
    box(mesh, (0.0, 0.300, -0.176), (0.240, 0.250, 0.110), 'tank', w_torso_y(0.30))
    box(mesh, (0.0, 0.300, -0.234), (0.170, 0.160, 0.040), 'hoodie', w_torso_y(0.30))
    for side in (1, -1):
        _robot_tube(mesh, [(side * 0.070, 0.400, -0.196), (side * 0.074, 0.470, -0.206),
                           (side * 0.078, 0.520, -0.220)], [0.020, 0.018, 0.016], 'metal', w_torso_y(0.42), seg=8)
        disc(mesh, (side * 0.078, 0.524, -0.222), 0.014, 'frame', w_torso_y(0.42), seg=12, axis='y')
        disc(mesh, (side * 0.130, 0.360, 0.072), 0.028, 'rib', w_torso_y(0.36), seg=16, axis='z')

    # ---------------- pelvis armor
    rings = [
        {'y': 0.082, 'rx': 0.188, 'rz': 0.132, 'cz': -0.016, 'w': blend((PELVIS, 0.6), (TORSO, 0.4))},
        {'y': 0.020, 'rx': 0.204, 'rz': 0.140, 'cz': -0.014, 'w': blend((PELVIS, 0.85), (TORSO, 0.15))},
        {'y': -0.050, 'rx': 0.194, 'rz': 0.134, 'cz': -0.012, 'w': [(PELVIS, 1.0)]},
        {'y': -0.105, 'rx': 0.160, 'rz': 0.118, 'cz': -0.010, 'w': [(PELVIS, 1.0)]},
    ]
    loft(mesh, rings, 18, 'denim', weights=None, superellipse=0.82,
         uv_fn=lambda u, v, r, i: uv('denim', u, v))
    # belt and hip plates
    _robot_belt = [
        {'y': 0.090, 'rx': 0.196, 'rz': 0.138, 'cz': -0.016, 'w': blend((PELVIS, 0.6), (TORSO, 0.4))},
        {'y': 0.048, 'rx': 0.194, 'rz': 0.136, 'cz': -0.016, 'w': blend((PELVIS, 0.75), (TORSO, 0.25))},
    ]
    loft(mesh, _robot_belt, 16, 'leather', weights=None, superellipse=0.84)
    box(mesh, (0.0, 0.078, 0.132), (0.080, 0.060, 0.024), 'metal', blend((PELVIS, 0.65), (TORSO, 0.35)))
    disc(mesh, (0.0, 0.078, 0.146), 0.018, 'eyes', blend((PELVIS, 0.65), (TORSO, 0.35)), seg=14, axis='z')
    for side in (1, -1):
        ellipsoid_custom(mesh, (side * 0.176, -0.008, 0.010), (0.036, 0.070, 0.082), 'tank', pw, lat_seg=7, lon_seg=12)
        ellipsoid_custom(mesh, (side * 0.108, -0.090, 0.0), (0.052, 0.052, 0.054), 'leather', pw, lat_seg=7, lon_seg=11)
    ellipsoid_custom(mesh, (0.0, -0.050, 0.082), (0.062, 0.080, 0.040), 'tank', pw, lat_seg=7, lon_seg=12)

    # ---------------- arms
    for side in (1, -1):
        wu = ARM_UL if side > 0 else ARM_UR
        wl = ARM_LL if side > 0 else ARM_LR
        sh = (side * 0.198, 0.426, 0.0)
        el = (side * 0.250, 0.130, 0.0)
        wr = (side * 0.250, -0.090, 0.0)
        # pauldron
        ellipsoid_custom(mesh, (side * 0.210, 0.448, 0.0), (0.088, 0.070, 0.090), 'tank',
                         blend((TORSO, 0.15), (wu, 0.85)), lat_seg=8, lon_seg=12)
        ring_tube(mesh, (side * 0.214, 0.412, 0.0), 0.078, 0.010, 'metal', [(wu, 1.0)], axis='y', seg=18, tube_seg=6)
        # shoulder ball
        ellipsoid_custom(mesh, sh, (0.052, 0.052, 0.052), 'leather', [(wu, 1.0)], lat_seg=7, lon_seg=11)
        # upper arm shell
        _robot_tube(mesh, [sh, (side * 0.216, 0.310, 0.0), (side * 0.238, 0.200, 0.0), el],
                    [0.064, 0.058, 0.054, 0.050], 'hoodie', [(wu, 1.0)], seg=10, outward=(side, 0, 0))
        # bicep plate and piston
        ellipsoid_custom(mesh, (side * 0.228, 0.290, 0.044), (0.046, 0.075, 0.030), 'tank', [(wu, 1.0)], lat_seg=7, lon_seg=12)
        _robot_tube(mesh, [(side * 0.236, 0.360, -0.052), (side * 0.246, 0.200, -0.054)], [0.012, 0.012], 'metal', [(wu, 1.0)], seg=7)
        # elbow ball and cap
        ellipsoid_custom(mesh, el, (0.050, 0.052, 0.052), 'leather', blend((wu, 0.5), (wl, 0.5)), lat_seg=7, lon_seg=11)
        ellipsoid_custom(mesh, (side * 0.250, 0.130, -0.054), (0.042, 0.044, 0.026), 'metal', [(wl, 1.0)], lat_seg=7, lon_seg=12)
        # forearm shell
        _robot_tube(mesh, [el, (side * 0.250, 0.050, 0.0), (side * 0.250, -0.020, 0.0), wr],
                    [0.054, 0.058, 0.054, 0.046], 'hoodie', [(wl, 1.0)], seg=10, outward=(side, 0, 0))
        ellipsoid_custom(mesh, (side * 0.250, 0.020, 0.042), (0.042, 0.085, 0.028), 'tank', [(wl, 1.0)], lat_seg=7, lon_seg=12)
        # glowing forearm strip
        box(mesh, (side * 0.250, 0.010, 0.066), (0.018, 0.060, 0.008), 'eyes', [(wl, 1.0)])
        ring_tube(mesh, (side * 0.250, -0.086, 0.0), 0.050, 0.012, 'metal', [(wl, 1.0)], axis='y', seg=16, tube_seg=6)
        # wrist ball
        ellipsoid_custom(mesh, (side * 0.250, -0.110, 0.0), (0.040, 0.036, 0.044), 'leather', [(wl, 1.0)], lat_seg=8, lon_seg=12)
        # mechanical hand: palm + 4 fingers + thumb
        box(mesh, (side * 0.250, -0.172, 0.022), (0.082, 0.092, 0.062), 'tank', [(wl, 1.0)])
        ellipsoid_custom(mesh, (side * 0.250, -0.180, 0.056), (0.036, 0.040, 0.018), 'metal', [(wl, 1.0)], lat_seg=6, lon_seg=10)
        for i in range(4):
            dx = (i - 1.5) * 0.022
            base = (side * 0.250 + dx, -0.222, 0.030)
            mid = (side * 0.250 + dx, -0.276, 0.040)
            tip = (side * 0.250 + dx, -0.326, 0.052)
            _robot_tube(mesh, [base, mid, tip], [0.011, 0.010, 0.008], 'metal', [(wl, 1.0)], seg=6)
            ellipsoid_custom(mesh, base, (0.012, 0.012, 0.012), 'leather', [(wl, 1.0)], lat_seg=4, lon_seg=6)
            ellipsoid_custom(mesh, mid, (0.011, 0.011, 0.011), 'leather', [(wl, 1.0)], lat_seg=4, lon_seg=6)
        # thumb
        tb = (side * 0.218, -0.170, 0.040)
        tm = (side * 0.198, -0.212, 0.064)
        tt = (side * 0.196, -0.250, 0.072)
        _robot_tube(mesh, [tb, tm, tt], [0.014, 0.012, 0.009], 'metal', [(wl, 1.0)], seg=6)
        ellipsoid_custom(mesh, tm, (0.013, 0.013, 0.013), 'leather', [(wl, 1.0)], lat_seg=4, lon_seg=6)

    # ---------------- legs
    for side in (1, -1):
        wt = THIGH_L if side > 0 else THIGH_R
        ws = SHIN_L if side > 0 else SHIN_R
        hip = (side * 0.110, -0.080, 0.0)
        knee = (side * 0.110, -0.475, 0.0)
        ank = (side * 0.110, -0.858, 0.0)
        # hip ball
        ellipsoid_custom(mesh, hip, (0.062, 0.062, 0.064), 'leather', [(wt, 1.0)], lat_seg=7, lon_seg=11)
        # thigh shell
        _robot_tube(mesh, [hip, (side * 0.108, -0.200, 0.0), (side * 0.110, -0.350, 0.0), knee],
                    [0.086, 0.082, 0.074, 0.064], 'denim', [(wt, 1.0)], seg=11, outward=(side, 0, 0))
        ellipsoid_custom(mesh, (side * 0.110, -0.250, 0.054), (0.060, 0.105, 0.034), 'tank', [(wt, 1.0)], lat_seg=8, lon_seg=12)
        _robot_tube(mesh, [(side * 0.158, -0.160, -0.040), (side * 0.160, -0.400, -0.040)], [0.014, 0.014], 'metal', [(wt, 1.0)], seg=6)
        # knee ball + armored knee cap
        ellipsoid_custom(mesh, knee, (0.066, 0.070, 0.070), 'leather', blend((wt, 0.5), (ws, 0.5)), lat_seg=7, lon_seg=11)
        ellipsoid_custom(mesh, (side * 0.110, -0.475, 0.064), (0.062, 0.068, 0.038), 'tank', blend((wt, 0.5), (ws, 0.5)), lat_seg=6, lon_seg=11)
        # shin shell
        _robot_tube(mesh, [knee, (side * 0.110, -0.620, 0.0), (side * 0.110, -0.760, 0.0), ank],
                    [0.068, 0.072, 0.064, 0.056], 'denim', [(ws, 1.0)], seg=11, outward=(side, 0, 0))
        ellipsoid_custom(mesh, (side * 0.110, -0.650, 0.056), (0.054, 0.115, 0.030), 'tank', [(ws, 1.0)], lat_seg=8, lon_seg=12)
        box(mesh, (side * 0.110, -0.650, 0.088), (0.020, 0.070, 0.010), 'eyes', [(ws, 1.0)])
        _robot_tube(mesh, [(side * 0.152, -0.540, -0.036), (side * 0.152, -0.810, -0.036)], [0.014, 0.014], 'metal', [(ws, 1.0)], seg=6)
        # ankle ball
        ellipsoid_custom(mesh, ank, (0.054, 0.050, 0.058), 'leather', [(ws, 1.0)], lat_seg=8, lon_seg=12)
        # heavy armored foot
        box(mesh, (side * 0.112, -0.902, 0.060), (0.150, 0.072, 0.250), 'tank', [(ws, 1.0)])
        ellipsoid_custom(mesh, (side * 0.112, -0.900, 0.158), (0.070, 0.046, 0.056), 'hoodie', [(ws, 1.0)], lat_seg=7, lon_seg=12)
        box(mesh, (side * 0.112, -0.944, 0.060), (0.164, 0.028, 0.270), 'leather', [(ws, 1.0)])
        box(mesh, (side * 0.112, -0.942, -0.070), (0.130, 0.044, 0.070), 'metal', [(ws, 1.0)])
        ellipsoid_custom(mesh, (side * 0.112, -0.872, -0.004), (0.072, 0.036, 0.060), 'metal', [(ws, 1.0)], lat_seg=6, lon_seg=12)
        box(mesh, (side * 0.112, -0.908, 0.118), (0.100, 0.016, 0.020), 'metal', [(ws, 1.0)])
    return set()
