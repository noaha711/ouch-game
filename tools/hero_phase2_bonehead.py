"""Phase 2 art-standard builder for Bonehead: a connected, stylised skeleton.

No Quaternius parts: every shape is original geometry on the 11-bone rig.
Warm ivory bones ('tank'), old yellowed arm bones ('rib'), dark cartilage
joint caps ('hair'), recessed cavities ('ear'), black satin bow tie ('bowtie')
and gold brass (gold tooth, bow-tie stud, one cuff link).
"""
import numpy as np

from hero_mesh import (
    PELVIS, TORSO, HEAD, ARM_UL, ARM_LL, ARM_UR, ARM_LR,
    THIGH_L, SHIN_L, THIGH_R, SHIN_R, blend,
)
from hero_v2_parts import smooth, clamp, w_torso_y, w_leg_y, w_neck_y
from hero_phase2_atlas import uvp
from hero_phase2_common import (
    loft2, ellipsoid2, tube2, ribbon2, panel2, box2, disc2, oval_ring, w_arm_all,
)


def _bone_tube(m, pts, radii, region, weights, seg=8, outward=(0, 0, 1), cap=True, uv_rect=None):
    if uv_rect is not None:
        u0, v0, u1, v1 = uv_rect
        return tube2(m, pts, radii, region, weights, seg=seg, cap=cap, outward=outward,
                     uv_fn=lambda t, a: uvp(region, u0 + (u1 - u0) * a, v0 + (v1 - v0) * t))
    return tube2(m, pts, radii, region, weights, seg=seg, cap=cap, outward=outward)


def _arc(m, center, rx, rz, a0, a1, n, region, weights, rad, seg=9, ry=0.0, start_y=0.0, end_y=0.0, cz=0.0):
    cx, cy, cz0 = center
    pts = []
    for i in range(n + 1):
        t = i / n
        a = a0 + (a1 - a0) * t
        x = cx + rx * np.sin(a)
        z = cz + rz * np.cos(a)
        y = cy + start_y + (end_y - start_y) * t + ry * np.sin(np.pi * t)
        pts.append((x, y, z))
    return _bone_tube(m, pts, rad, region, weights, seg=seg, outward=(0, 0, 1))


# ================================================================== SKULL
def add_skull(m):
    wh = [(HEAD, 1.0)]
    # cranial vault
    ellipsoid2(m, (0.0, 0.738, -0.014), (0.101, 0.099, 0.108), 'tank', wh,
               lat_seg=10, lon_seg=20, uv_rect=(0.03, 0.04, 0.97, 0.58))
    # frontal bone / brow plate
    ellipsoid2(m, (0.0, 0.704, 0.070), (0.076, 0.032, 0.040), 'tank', wh,
               lat_seg=7, lon_seg=16, uv_rect=(0.05, 0.10, 0.95, 0.45))
    # brow ridges, arching over each socket
    for side in (1, -1):
        pts = [(side * 0.010, 0.704, 0.111), (side * 0.032, 0.713, 0.114),
               (side * 0.058, 0.708, 0.104), (side * 0.074, 0.696, 0.084)]
        _bone_tube(m, pts, [0.0080, 0.0100, 0.0096, 0.0072], 'tank', wh, seg=8)
    # orbits: dark recessed cavities with raised ivory rims
    for side in (1, -1):
        cx, cy, cz = side * 0.039, 0.677, 0.098
        ellipsoid2(m, (cx, cy, cz - 0.012), (0.029, 0.026, 0.022), 'ear', wh,
                   lat_seg=7, lon_seg=14, uv_rect=(0.08, 0.08, 0.92, 0.92))
        oval_ring(m, (cx, cy, cz + 0.004), 0.031, 0.028, 0.0080, 'tank', wh, seg=22, tube_seg=7, axis='z')
        # lower orbital rim
        pts = [(cx - side * 0.028, cy - 0.026, cz + 0.004), (cx, cy - 0.032, cz + 0.010),
               (cx + side * 0.029, cy - 0.022, cz + 0.003)]
        _bone_tube(m, pts, [0.0058, 0.0066, 0.0058], 'tank', wh, seg=6)
    # cheekbones and zygomatic arches running back toward the ears
    for side in (1, -1):
        ellipsoid2(m, (side * 0.058, 0.652, 0.078), (0.032, 0.013, 0.024), 'tank', wh,
                   lat_seg=7, lon_seg=14, uv_rect=(0.06, 0.12, 0.94, 0.80))
        # cheek hollow below the arch
        ellipsoid2(m, (side * 0.056, 0.628, 0.050), (0.016, 0.020, 0.022), 'tank', wh,
                   lat_seg=6, lon_seg=12, uv_rect=(0.1, 0.1, 0.9, 0.6))
    # nasal bridge and cavity (inverted heart)
    _bone_tube(m, [(0.0, 0.688, 0.108), (0.0, 0.668, 0.118), (0.0, 0.650, 0.122)],
               [0.0080, 0.0086, 0.0100], 'tank', wh, seg=8)
    ellipsoid2(m, (0.0, 0.649, 0.108), (0.011, 0.016, 0.010), 'ear', wh, lat_seg=6, lon_seg=12)
    for side in (1, -1):
        ellipsoid2(m, (side * 0.0115, 0.633, 0.108), (0.0105, 0.015, 0.010), 'ear', wh, lat_seg=6, lon_seg=12)
    # tiny bony nasal septum
    _bone_tube(m, [(0.0, 0.646, 0.113), (0.0, 0.622, 0.114)], [0.0032, 0.0036], 'tank', wh, seg=5)
    # maxilla (upper jaw)
    ellipsoid2(m, (0.0, 0.618, 0.076), (0.056, 0.029, 0.050), 'tank', wh,
               lat_seg=8, lon_seg=18, uv_rect=(0.05, 0.08, 0.95, 0.88))
    # upper teeth along the dental arch, one gold tooth on his left
    for i, x in enumerate((-0.040, -0.029, -0.018, -0.007, 0.006, 0.018, 0.030, 0.040)):
        z = 0.080 + 0.043 * np.sqrt(max(0.05, 1.0 - (x / 0.058) ** 2))
        gold = (i == 6)
        y = 0.604 if not gold else 0.602
        box2(m, (x, y, z + 0.002), (0.0098 if not gold else 0.0115, 0.0155 if not gold else 0.0185, 0.009),
             'gold' if gold else 'tank', wh, uv_rect=(0.15, 0.15, 0.85, 0.85))

    # mandible: hinged at both condyles, sweeping down the rami and around the chin
    jaw_v0 = len(m.pos)
    jaw_pts = [(-0.078, 0.654, -0.008), (-0.074, 0.624, -0.002), (-0.064, 0.596, 0.022),
               (-0.044, 0.572, 0.072), (-0.018, 0.560, 0.104), (0.0, 0.556, 0.113),
               (0.018, 0.560, 0.104), (0.044, 0.572, 0.072), (0.064, 0.596, 0.022),
               (0.074, 0.624, -0.002), (0.078, 0.654, -0.008)]
    jaw_r = [0.0115, 0.0122, 0.0132, 0.0138, 0.0146, 0.0158, 0.0146, 0.0138, 0.0132, 0.0122, 0.0115]
    _bone_tube(m, jaw_pts, jaw_r, 'tank', wh, seg=10, outward=(0, 0, 1))
    for side in (1, -1):
        # condyle head (the hinge), jaw angle flare, coronoid process
        ellipsoid2(m, (side * 0.079, 0.657, -0.008), (0.014, 0.015, 0.014), 'tank', wh, lat_seg=6, lon_seg=10)
        ellipsoid2(m, (side * 0.061, 0.590, 0.024), (0.017, 0.022, 0.017), 'tank', wh, lat_seg=6, lon_seg=10)
        _bone_tube(m, [(side * 0.068, 0.600, 0.010), (side * 0.062, 0.630, 0.018), (side * 0.052, 0.646, 0.026)],
                   [0.0080, 0.0072, 0.0042], 'tank', wh, seg=6)
    # lower teeth on the mandible, tucked slightly behind the uppers
    for x in (-0.034, -0.023, -0.012, 0.0, 0.012, 0.023, 0.034):
        z = 0.084 + 0.038 * np.sqrt(max(0.05, 1.0 - (x / 0.050) ** 2))
        box2(m, (x, 0.586, z), (0.0090, 0.0125, 0.008), 'tank', wh, uv_rect=(0.2, 0.2, 0.8, 0.8))
    # dark mouth gap behind the teeth
    ellipsoid2(m, (0.0, 0.596, 0.094), (0.036, 0.011, 0.010), 'ear', wh, lat_seg=5, lon_seg=12)
    # Phase 3 jaw helper: the whole mandible, lower teeth and mouth gap hinge
    m.tag(jaw_v0, len(m.pos), 'jaw')

    # subtle cranial sutures (thin old-bone lines across the vault)
    _bone_tube(m, [(-0.062, 0.800, 0.060), (-0.030, 0.826, 0.040), (0.010, 0.834, 0.020),
                   (0.048, 0.816, -0.008), (0.070, 0.790, -0.040)], 0.0028, 'rib', wh, seg=5)
    _bone_tube(m, [(0.0, 0.836, 0.020), (0.006, 0.828, -0.030), (0.0, 0.808, -0.078),
                   (-0.004, 0.778, -0.108)], 0.0026, 'rib', wh, seg=5)


def add_spine_neck(m):
    wh = [(HEAD, 1.0)]
    # cervical vertebrae: weight smoothly from head into torso
    for i, (y, z, rx, ry, rz) in enumerate(((0.540, -0.014, 0.032, 0.015, 0.028),
                                            (0.510, -0.016, 0.034, 0.016, 0.030),
                                            (0.478, -0.018, 0.038, 0.017, 0.033))):
        w = w_neck_y(y)
        ellipsoid2(m, (0.0, y, z), (rx, ry, rz), 'tank', w, lat_seg=6, lon_seg=12)
        # spinal process pointing back
        tube2(m, [(0.0, y, z - rz * 0.7), (0.0, y - 0.006, z - rz - 0.016)], [0.0075, 0.0048], 'rib', w, seg=6, cap=True)
        # transverse processes
        for side in (1, -1):
            tube2(m, [(side * 0.022, y, z), (side * 0.044, y - 0.002, z - 0.004), (side * 0.049, y - 0.004, z - 0.008)],
                  [0.0072, 0.0058, 0.0040], 'tank', w, seg=6, cap=True)
        # disc gap cartilage
        ellipsoid2(m, (0.0, y - 0.015, z + 0.002), (rx * 0.82, 0.006, rz * 0.82), 'hair', w, lat_seg=4, lon_seg=10)
    # hyoid bone under the jaw
    ellipsoid2(m, (0.0, 0.548, 0.048), (0.020, 0.006, 0.012), 'tank', blend((HEAD, 0.6), (TORSO, 0.4)), lat_seg=4, lon_seg=10)


RIBS = [
    # y_back, y_front, rx, rz, radius, a_end, cartilage
    (0.438, 0.424, 0.106, 0.080, 0.0082, 0.28, True),
    (0.421, 0.400, 0.126, 0.093, 0.0094, 0.24, True),
    (0.402, 0.372, 0.139, 0.100, 0.0100, 0.22, True),
    (0.381, 0.344, 0.145, 0.103, 0.0104, 0.20, True),
    (0.358, 0.316, 0.143, 0.101, 0.0100, 0.20, True),
    (0.335, 0.290, 0.135, 0.095, 0.0094, 0.24, True),
    (0.312, 0.268, 0.123, 0.087, 0.0086, 0.72, False),
]


def add_ribcage(m):
    wt = [(TORSO, 1.0)]
    # sternum: manubrium, body and xiphoid
    ellipsoid2(m, (0.0, 0.428, 0.083), (0.036, 0.030, 0.016), 'tank', wt, lat_seg=7, lon_seg=14)
    ellipsoid2(m, (0.0, 0.378, 0.086), (0.027, 0.040, 0.014), 'tank', wt, lat_seg=7, lon_seg=14)
    ellipsoid2(m, (0.0, 0.330, 0.083), (0.013, 0.027, 0.010), 'tank', wt, lat_seg=6, lon_seg=12)
    _bone_tube(m, [(0.0, 0.438, 0.092), (0.0, 0.400, 0.093), (0.0, 0.355, 0.093), (0.0, 0.312, 0.089)],
               [0.0090, 0.0085, 0.0080, 0.0062], 'tank', wt, seg=7)
    # thoracic spine behind the sternum
    for i, y in enumerate((0.434, 0.414, 0.394, 0.374, 0.353, 0.332, 0.311, 0.290)):
        z = -0.070 - 0.003 * np.sin(i / 7 * np.pi)
        ellipsoid2(m, (0.0, y, z), (0.027, 0.0115, 0.022), 'tank', wt, lat_seg=5, lon_seg=12)
        # spinous process
        tube2(m, [(0.0, y, z - 0.014), (0.0, y - 0.012, z - 0.036)], [0.0068, 0.0042], 'rib', wt, seg=5, cap=True)
        # transverse processes reaching the rib heads
        for side in (1, -1):
            tube2(m, [(side * 0.016, y, z - 0.002), (side * 0.044, y, z - 0.016)], [0.0082, 0.0070], 'tank', wt, seg=6, cap=True)
        # joint disc
        ellipsoid2(m, (0.0, y - 0.0105, z + 0.004), (0.021, 0.0045, 0.018), 'hair', wt, lat_seg=4, lon_seg=10)

    for (yb, yf, rx, rz, rad, a_end, cart) in RIBS:
        cz = -0.004
        for side in (1, -1):
            a0 = np.pi - 0.38
            pts = []
            n = 10
            for i in range(n + 1):
                t = i / n
                a = a0 + (a_end - a0) * t
                # slight twist so the rib is flatter where it wraps the side
                x = side * rx * np.sin(a)
                z = cz + rz * np.cos(a)
                y = yb + (yf - yb) * t + 0.008 * np.sin(np.pi * t)
                pts.append((x, y, z))
            radii = [rad * (0.94 + 0.12 * np.sin(np.pi * i / n)) for i in range(n + 1)]
            # each rib is its own tube, leaving natural gaps of about 1.5 cm
            _bone_tube(m, pts, radii, 'tank', wt, seg=9, outward=(side, 0, 0))
            end = pts[-1]
            # slightly bulbous costochondral junction
            ellipsoid2(m, end, (rad * 1.18, rad * 1.10, rad * 1.18), 'tank', wt, lat_seg=4, lon_seg=8)
            if cart:
                # costal cartilage curving into the sternum
                st = (side * 0.019, min(yf - 0.002, 0.432), 0.088)
                p1 = (end[0] * 0.66 + st[0] * 0.34, end[1] - 0.006, end[2] + (st[2] - end[2]) * 0.62 + 0.012)
                _bone_tube(m, [end, p1, st], [rad * 0.86, rad * 0.80, rad * 0.76], 'hair', wt,
                           seg=7, outward=(0, 0, 1))
                ellipsoid2(m, st, (rad * 1.0, rad * 1.0, rad * 0.8), 'hair', wt, lat_seg=4, lon_seg=8)

    # shoulder girdle: clavicles, acromions, scapulae
    for side in (1, -1):
        clav = [(side * 0.018, 0.434, 0.094), (side * 0.062, 0.442, 0.086),
                (side * 0.108, 0.446, 0.060), (side * 0.150, 0.446, 0.028), (side * 0.176, 0.441, 0.010)]
        _bone_tube(m, clav, [0.0110, 0.0110, 0.0100, 0.0100, 0.0120], 'tank', wt, seg=8,
                   outward=(0, 0, 1), uv_rect=(0.05, 0.1, 0.95, 0.9))
        # acromion and glenoid lip
        ellipsoid2(m, (side * 0.174, 0.438, 0.004), (0.022, 0.019, 0.027), 'tank', wt, lat_seg=6, lon_seg=12)
        ellipsoid2(m, (side * 0.158, 0.426, -0.010), (0.017, 0.024, 0.020), 'tank', wt, lat_seg=6, lon_seg=12)
        # scapula blade: flattened triangular plate on the upper back
        ellipsoid2(m, (side * 0.080, 0.386, -0.084), (0.052, 0.068, 0.014), 'tank', wt,
                   lat_seg=8, lon_seg=16, uv_rect=(0.05, 0.1, 0.95, 0.9))
        # scapular spine ridge and acromial neck
        _bone_tube(m, [(side * 0.038, 0.414, -0.094), (side * 0.082, 0.414, -0.100),
                       (side * 0.128, 0.420, -0.084), (side * 0.164, 0.434, -0.030)],
                   [0.0078, 0.0090, 0.0090, 0.0100], 'tank', wt, seg=7)
        # bottom angle of the scapula
        ellipsoid2(m, (side * 0.068, 0.336, -0.080), (0.024, 0.020, 0.012), 'tank', wt, lat_seg=5, lon_seg=10)


def add_pelvis_spine(m):
    wp = [(PELVIS, 1.0)]
    # lumbar vertebrae, transitioning to the pelvis
    for i, y in enumerate((0.270, 0.240, 0.208)):
        w = w_torso_y(y)
        ellipsoid2(m, (0.0, y, -0.056), (0.032, 0.016, 0.027), 'tank', w, lat_seg=6, lon_seg=14)
        for side in (1, -1):
            tube2(m, [(side * 0.022, y, -0.052), (side * 0.050, y - 0.002, -0.044)], [0.0100, 0.0068], 'tank', w, seg=6, cap=True)
        ellipsoid2(m, (0.0, y - 0.014, -0.054), (0.026, 0.006, 0.023), 'hair', w, lat_seg=4, lon_seg=10)
        # lower lumbar spinous process (broad and hatchet-shaped)
        _bone_tube(m, [(0.0, y, -0.078), (0.0, y - 0.008, -0.106), (0.0, y - 0.014, -0.112)], [0.0090, 0.0068, 0.0042], 'rib', w, seg=6)
    # sacrum
    ellipsoid2(m, (0.0, 0.166, -0.050), (0.046, 0.052, 0.030), 'tank', wp, lat_seg=8, lon_seg=14)
    for i in range(3):
        y = 0.180 - i * 0.022
        ellipsoid2(m, (0.0, y, -0.076), (0.012, 0.0065, 0.008), 'rib', wp, lat_seg=4, lon_seg=8)
    # tail stub / coccyx
    _bone_tube(m, [(0.0, 0.120, -0.062), (0.0, 0.102, -0.046), (0.0, 0.092, -0.030)],
               [0.010, 0.0075, 0.0042], 'tank', wp, seg=7)
    for side in (1, -1):
        # iliac wing (flattened blade), iliac crest, ASIS
        ellipsoid2(m, (side * 0.084, 0.140, -0.022), (0.044, 0.056, 0.022), 'tank', wp,
                   lat_seg=8, lon_seg=16, uv_rect=(0.05, 0.08, 0.95, 0.9))
        _bone_tube(m, [(side * 0.044, 0.188, -0.022), (side * 0.078, 0.192, -0.032),
                       (side * 0.114, 0.176, -0.032), (side * 0.136, 0.150, -0.024)],
                   [0.0110, 0.0120, 0.0115, 0.0100], 'tank', wp, seg=8)
        ellipsoid2(m, (side * 0.136, 0.146, -0.020), (0.013, 0.014, 0.011), 'tank', wp, lat_seg=5, lon_seg=9)
        _bone_tube(m, [(side * 0.126, 0.142, 0.008), (side * 0.126, 0.116, 0.010), (side * 0.118, 0.096, 0.012)],
                   [0.0095, 0.0100, 0.0120], 'tank', wp, seg=7)
        # pelvic ring (pubis and ischium) sweeping into the front of the pelvis
        _bone_tube(m, [(side * 0.104, 0.100, 0.018), (side * 0.100, 0.060, 0.048),
                       (side * 0.070, 0.034, 0.068), (side * 0.036, 0.024, 0.076), (side * 0.015, 0.018, 0.076)],
                   [0.0135, 0.0122, 0.0112, 0.0112, 0.0128], 'tank', wp, seg=9, outward=(side * 0.5, -1, 1))
        # ischium ring behind the socket
        _bone_tube(m, [(side * 0.100, 0.070, -0.010), (side * 0.088, 0.040, -0.040),
                       (side * 0.060, 0.026, -0.050), (side * 0.034, 0.026, -0.036)],
                   [0.0128, 0.0120, 0.0108, 0.0120], 'tank', wp, seg=8, outward=(side, -1, -1))
        ellipsoid2(m, (side * 0.102, 0.036, -0.038), (0.020, 0.022, 0.016), 'tank', wp, lat_seg=6, lon_seg=10)
        # acetabulum: raised socket rim with a dark recessed cup facing the femur
        socket_c = (side * 0.103, 0.094, 0.006)
        oval_ring(m, (side * 0.118, 0.094, 0.006), 0.031, 0.031, 0.0082, 'tank', wp, seg=24, tube_seg=7, axis='x')
        disc2(m, (side * 0.116, 0.094, 0.006), 0.027, 'ear', wp, seg=20, axis='x')
        # pubic symphysis
    ellipsoid2(m, (0.0, 0.022, 0.074), (0.015, 0.018, 0.008), 'tank', [(PELVIS, 1.0)], lat_seg=6, lon_seg=12)


# ================================================================== LEGS
def _leg_w(y, side):
    return w_leg_y(y, side)


def add_leg(m, side):
    th = THIGH_L if side > 0 else THIGH_R
    sh = SHIN_L if side > 0 else SHIN_R
    # femoral head rolling in the socket: mostly pelvis, a little thigh
    ellipsoid2(m, (side * 0.106, 0.094, 0.005), (0.031, 0.031, 0.031), 'tank',
               blend((PELVIS, 0.72), (th, 0.28)), lat_seg=8, lon_seg=14)
    ellipsoid2(m, (side * 0.118, 0.070, 0.002), (0.017, 0.013, 0.016), 'hair',
               blend((PELVIS, 0.45), (th, 0.55)), lat_seg=5, lon_seg=10)
    # femoral neck and greater trochanter
    _bone_tube(m, [(side * 0.108, 0.090, 0.004), (side * 0.116, 0.074, 0.000), (side * 0.120, 0.058, -0.001)],
               [0.022, 0.021, 0.022], 'tank', blend((PELVIS, 0.35), (th, 0.65)), seg=9)
    ellipsoid2(m, (side * 0.134, 0.060, -0.006), (0.022, 0.032, 0.024), 'tank', _leg_w(0.060, side), lat_seg=6, lon_seg=12)
    # femur shaft with a natural bow
    fpts = [(side * 0.120, 0.050, -0.002), (side * 0.115, -0.020, 0.000), (side * 0.109, -0.120, 0.004),
            (side * 0.105, -0.230, 0.006), (side * 0.105, -0.330, 0.004), (side * 0.106, -0.460, 0.002),
            (side * 0.106, -0.560, 0.000), (side * 0.106, -0.588, 0.000)]
    frad = [0.024, 0.022, 0.021, 0.020, 0.020, 0.022, 0.026, 0.024]
    fw = [_leg_w(p[1], side) for p in fpts]
    _bone_tube(m, fpts, frad, 'tank', fw, seg=10, outward=(side, 0, 1))
    # femoral condyles: two rounded knuckles at the knee
    for z in (-0.016, 0.018):
        ellipsoid2(m, (side * 0.106, -0.598, z), (0.021, 0.026, 0.021), 'tank', _leg_w(-0.598, side), lat_seg=6, lon_seg=12)
    # dark cartilage knee joint and patella (kneecap)
    ellipsoid2(m, (side * 0.106, -0.606, 0.000), (0.028, 0.022, 0.034), 'hair', blend((th, 0.35), (sh, 0.65)), lat_seg=6, lon_seg=12)
    ellipsoid2(m, (side * 0.106, -0.566, 0.050), (0.024, 0.030, 0.014), 'tank', blend((th, 0.45), (sh, 0.55)), lat_seg=7, lon_seg=14)
    # tibia (shin bone): broad plateau tapering to a narrow ankle shaft
    tpts = [(side * 0.104, -0.620, 0.002), (side * 0.104, -0.650, 0.004), (side * 0.106, -0.700, 0.002),
            (side * 0.108, -0.780, 0.000), (side * 0.108, -0.850, -0.002), (side * 0.108, -0.874, -0.004)]
    trad = [0.028, 0.025, 0.022, 0.020, 0.020, 0.023]
    tw = [_leg_w(p[1], side) for p in tpts]
    _bone_tube(m, tpts, trad, 'tank', tw, seg=10, outward=(side, 0, 1))
    # tibial tuberosity just below the kneecap
    ellipsoid2(m, (side * 0.106, -0.652, 0.028), (0.015, 0.024, 0.010), 'tank', _leg_w(-0.652, side), lat_seg=5, lon_seg=10)
    # fibula: thin, slightly yellowed, clearly separate from the tibia
    fpts2 = [(side * 0.129, -0.632, -0.006), (side * 0.126, -0.700, -0.006),
             (side * 0.130, -0.790, -0.006), (side * 0.131, -0.856, -0.004), (side * 0.129, -0.876, -0.002)]
    fw2 = [_leg_w(p[1], side) for p in fpts2]
    _bone_tube(m, fpts2, [0.0088, 0.0080, 0.0084, 0.0092, 0.0105], 'rib', fw2, seg=8, outward=(side, 0, 0))
    ellipsoid2(m, (side * 0.128, -0.628, -0.006), (0.011, 0.013, 0.011), 'tank', _leg_w(-0.628, side), lat_seg=5, lon_seg=9)
    # ankle: medial and lateral malleoli
    for dx in (-0.022, 0.022):
        ellipsoid2(m, (side * 0.108 + dx, -0.858, -0.004), (0.012, 0.019, 0.014), 'tank', _leg_w(-0.858, side), lat_seg=5, lon_seg=10)
    # talus at the ankle
    ellipsoid2(m, (side * 0.108, -0.888, -0.008), (0.030, 0.023, 0.032), 'tank',
               blend((sh, 0.85), (th, 0.15)), lat_seg=7, lon_seg=14)
    # heel bone (calcaneus) with a readable heel spur and rounded bottom
    ellipsoid2(m, (side * 0.108, -0.922, -0.066), (0.033, 0.028, 0.043), 'tank', [(sh, 1.0)], lat_seg=8, lon_seg=14)
    ellipsoid2(m, (side * 0.108, -0.935, -0.096), (0.022, 0.014, 0.018), 'tank', [(sh, 1.0)], lat_seg=5, lon_seg=10)
    # midfoot / navicular-cuneiform bridge
    _bone_tube(m, [(side * 0.108, -0.912, -0.032), (side * 0.108, -0.914, 0.004), (side * 0.108, -0.918, 0.038)],
               [0.021, 0.022, 0.022], 'tank', [(sh, 1.0)], seg=9, outward=(0, 1, 0))
    ellipsoid2(m, (side * 0.108, -0.914, 0.004), (0.027, 0.019, 0.024), 'tank', [(sh, 1.0)], lat_seg=6, lon_seg=12)
    # five metatarsals fanning to the toes, each with phalanges
    toe_spec = [(-0.040, 0.072, 0.070, 0.0078), (-0.020, 0.088, 0.086, 0.0074), (0.000, 0.098, 0.098, 0.0078),
                (0.020, 0.094, 0.090, 0.0072), (0.038, 0.080, 0.074, 0.0064)]
    for i, (dx, zmid, ztip, rad) in enumerate(toe_spec):
        bx = side * (0.108 + dx * 0.45)
        mx = side * (0.108 + dx * 0.85)
        tx = side * (0.108 + dx)
        base = (bx, -0.920, 0.020)
        mid = (mx, -0.932, zmid)
        _bone_tube(m, [base, ((bx + mx) * 0.5, -0.928, (0.020 + zmid) * 0.5), mid],
                   [rad * 1.18, rad * 1.02, rad * 1.22], 'tank', [(sh, 1.0)], seg=7, outward=(0, 1, 0))
        # proximal + distal toe phalanges
        p1 = (mx, -0.936, ztip - (ztip - zmid) * 0.25)
        p2 = (tx, -0.936, ztip)
        _bone_tube(m, [mid, p1], [rad * 0.92, rad * 0.84], 'tank', [(sh, 1.0)], seg=7, outward=(0, 1, 0))
        _bone_tube(m, [p1, p2], [rad * 0.80, rad * 0.62], 'tank', [(sh, 1.0)], seg=7, outward=(0, 1, 0))
        ellipsoid2(m, p2, (rad * 0.86, rad * 0.74, rad * 0.92), 'tank', [(sh, 1.0)], lat_seg=5, lon_seg=8)
        ellipsoid2(m, mid, (rad * 1.28, rad * 1.12, rad * 1.28), 'tank', [(sh, 1.0)], lat_seg=5, lon_seg=8)


# ================================================================== ARMS
def add_arm(m, side):
    au = ARM_UL if side > 0 else ARM_UR
    al = ARM_LL if side > 0 else ARM_LR
    old = side < 0  # his right arm is the yellowed, older bone
    arm_reg = 'rib' if old else 'tank'
    w_sh = blend((TORSO, 0.30), (au, 0.70))
    w_el = [(au, 1.0)]  # elbow caps ride the upper arm so they never drift
    # humeral head seated under the acromion, with a cartilage collar
    ellipsoid2(m, (side * 0.170, 0.432, 0.002), (0.031, 0.031, 0.029), arm_reg, w_sh, lat_seg=8, lon_seg=14)
    ellipsoid2(m, (side * 0.176, 0.412, 0.000), (0.021, 0.012, 0.021), 'hair', blend((au, 0.85), (TORSO, 0.15)),
               lat_seg=5, lon_seg=10)
    # humerus, slightly bowed
    hpts = [(side * 0.172, 0.428, 0.001), (side * 0.184, 0.400, 0.000), (side * 0.214, 0.332, -0.002),
            (side * 0.240, 0.258, -0.003), (side * 0.250, 0.185, -0.002), (side * 0.250, 0.130, -0.002)]
    hrad = [0.024, 0.025, 0.022, 0.020, 0.020, 0.026]
    hw = [w_arm_all(p[1], p[0], p[2], side) for p in hpts]
    _bone_tube(m, hpts, hrad, arm_reg, hw, seg=10, outward=(0, 0, 1))
    # elbow condyles and olecranon
    ellipsoid2(m, (side * 0.250, 0.122, 0.000), (0.028, 0.023, 0.020), 'hair', w_el, lat_seg=6, lon_seg=12)
    for z in (-0.019, 0.019):
        ellipsoid2(m, (side * 0.250, 0.120, z), (0.016, 0.021, 0.015), arm_reg, w_el, lat_seg=6, lon_seg=10)
    ellipsoid2(m, (side * 0.250, 0.134, -0.034), (0.015, 0.020, 0.016), arm_reg, w_el, lat_seg=5, lon_seg=10)
    # radius (outer) and ulna (inner) with a clear gap between them
    rpts = [(side * 0.263, 0.112, 0.012), (side * 0.267, 0.050, 0.016), (side * 0.266, -0.022, 0.014),
            (side * 0.262, -0.070, 0.010), (side * 0.257, -0.108, 0.008)]
    rrad = [0.0135, 0.0118, 0.0108, 0.0118, 0.0150]
    rw = [w_arm_all(p[1], p[0], p[2], side) for p in rpts]
    _bone_tube(m, rpts, rrad, arm_reg, rw, seg=9, outward=(side, 0, 1))
    upts = [(side * 0.237, 0.127, -0.008), (side * 0.233, 0.070, -0.005), (side * 0.236, 0.000, -0.003),
            (side * 0.240, -0.060, -0.004), (side * 0.239, -0.104, -0.005)]
    urad = [0.0132, 0.0104, 0.0094, 0.0092, 0.0090]
    uw = [w_arm_all(p[1], p[0], p[2], side) for p in upts]
    _bone_tube(m, upts, urad, arm_reg, uw, seg=9, outward=(-side, 0, -1))
    ellipsoid2(m, (side * 0.238, -0.112, -0.005), (0.0105, 0.0115, 0.0100), 'tank', [(al, 1.0)], lat_seg=5, lon_seg=9)
    ellipsoid2(m, (side * 0.257, -0.114, 0.008), (0.0130, 0.0095, 0.0135), 'tank', [(al, 1.0)], lat_seg=5, lon_seg=10)

    # wrist carpals: two rows of four small pebbles
    wc = [(al, 1.0)]
    for row, y in enumerate((-0.122, -0.136)):
        for dx, dz in ((-0.014, 0.010), (-0.014, -0.010), (0.012, 0.010), (0.012, -0.010)):
            ellipsoid2(m, (side * 0.247 + dx * 0.9, y, dz), (0.0105, 0.0100, 0.0105), arm_reg, wc,
                       lat_seg=5, lon_seg=9, uv_rect=(0.15, 0.15, 0.85, 0.85))

    # metacarpals fanning from the wrist to the knuckles
    knuckles = [(-0.028, -0.206, 0.0092), (-0.010, -0.212, 0.0098), (0.008, -0.210, 0.0094), (0.025, -0.202, 0.0088)]
    for zt, yk, rad in knuckles:
        zb = zt * 0.65
        base = (side * 0.247, -0.144, zb)
        mid = (side * 0.249, -0.176, zb + (zt - zb) * 0.5)
        kn = (side * 0.247, yk, zt)
        _bone_tube(m, [base, mid, kn], [rad * 0.88, rad * 1.00, rad * 1.28], arm_reg, wc, seg=7, outward=(0, 0, 1))
        ellipsoid2(m, kn, (rad * 1.42, rad * 1.30, rad * 1.42), 'tank', wc, lat_seg=5, lon_seg=9)
        # proximal and distal phalanges, relaxed curl toward the body
        p1 = (side * (0.247 - 0.004), yk - 0.032, zt + 0.001)
        p2 = (side * (0.247 - 0.017), yk - 0.060, zt + 0.003)
        _bone_tube(m, [kn, p1], [rad * 0.94, rad * 0.82], arm_reg, wc, seg=7, outward=(side * 0.3, 0, 1))
        ellipsoid2(m, p1, (rad * 1.04, rad * 1.04, rad * 1.04), 'tank', wc, lat_seg=5, lon_seg=8)
        _bone_tube(m, [p1, p2], [rad * 0.78, rad * 0.62], arm_reg, wc, seg=7, outward=(side * 0.3, 0, 1))
        ellipsoid2(m, p2, (rad * 0.80, rad * 0.76, rad * 0.84), 'tank', wc, lat_seg=5, lon_seg=8)
    # thumb: metacarpal + two phalanges, angled forward
    tb = (side * 0.233, -0.150, 0.026)
    tm = (side * 0.220, -0.176, 0.044)
    tj = (side * 0.212, -0.196, 0.054)
    tt = (side * 0.206, -0.220, 0.060)
    _bone_tube(m, [tb, tm, tj], [0.0115, 0.0110, 0.0125], arm_reg, wc, seg=8, outward=(0, 0, 1))
    ellipsoid2(m, tj, (0.0130, 0.0130, 0.0130), 'tank', wc, lat_seg=5, lon_seg=9)
    _bone_tube(m, [tj, tt], [0.0092, 0.0064], arm_reg, wc, seg=7, outward=(0, 0, 1))
    ellipsoid2(m, tt, (0.0082, 0.0080, 0.0086), 'tank', wc, lat_seg=5, lon_seg=8)


# ================================================================== BOW TIE + DETAILS
def add_bowtie(m):
    bt_v0 = len(m.pos)
    w = [(TORSO, 1.0)]
    cx, cy, cz = 0.0, 0.470, 0.108
    # centre knot, slightly proud of the throat
    ellipsoid2(m, (cx, cy, cz + 0.012), (0.017, 0.020, 0.015), 'bowtie', w, lat_seg=6, lon_seg=12)
    _bone_tube(m, [(cx, cy, cz - 0.002), (cx, cy, cz + 0.030)], [0.013, 0.016], 'bowtie', w, seg=8)
    # two folded wings, wider at the outer edge with a pinched centre
    for side in (1, -1):
        pts = [(side * 0.010, cy, cz + 0.008), (side * 0.038, cy + 0.004, cz + 0.002),
               (side * 0.076, cy + 0.010, cz - 0.004), (side * 0.102, cy + 0.014, cz - 0.010)]
        ws = [[(TORSO, 1.0)]] * 4
        # a flat folded ribbon: wide in y, slim in z, widening toward the tip
        ribbon2(m, pts, [0.011, 0.018, 0.027, 0.034], [0.009, 0.010, 0.011, 0.009], 'bowtie', w,
                outward=(0, 0, 1), seg=8, uv_rect=(0.05, 0.08, 0.95, 0.92))
        # crease lines on the wing
        for dy in (-0.7, 0.7):
            cp = [(side * 0.018, cy + dy * 0.010, cz + 0.012),
                  (side * 0.050, cy + 0.004 + dy * 0.017, cz + 0.007),
                  (side * 0.086, cy + 0.012 + dy * 0.024, cz - 0.001)]
            tube2(m, cp, 0.0022, 'rib' if False else 'bowtie', w, seg=4, cap=True, outward=(0, 0, 1))
        # gold corner stud
        ellipsoid2(m, (side * 0.084, cy + 0.011, cz + 0.007), (0.0080, 0.0080, 0.0052), 'gold', w, lat_seg=5, lon_seg=8)
    # collar band around the cervical spine
    oval_ring(m, (0.0, 0.505, -0.010), 0.058, 0.056, 0.0060, 'bowtie', w, seg=22, tube_seg=6, axis='y')
    # Phase 3 prop helper: the bow tie can be wiggled and straightened on its own
    m.tag(bt_v0, len(m.pos), 'bowtie')


def build_bonehead(m, q=None, labels=None):
    add_skull(m)
    add_spine_neck(m)
    add_ribcage(m)
    add_pelvis_spine(m)
    for side in (1, -1):
        add_leg(m, side)
        add_arm(m, side)
    add_bowtie(m)
