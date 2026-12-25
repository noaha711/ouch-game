"""Phase 02 art pass for Viper Vale only.

A Viper-specific rebuild of the adult parkour courier: heart-shaped face with
painted features on a planar face decal, hooded side-glance eyes and an
asymmetric smile, a scalp cap with roots, visible hair tie and one sculpted
ponytail, a fitted cropped teal zip top with a diagonal zip seam and one
contrasting pull, a natural waist into fitted shorts with a thick waistband,
continuous shoulder-to-sleeve contours, real wrist/palm/thumb-web/hand shapes
with relaxed curved fingers, fitted pack straps and practical boots.

Everything stays on the existing OUCH 11-body rig plus its 14 helper bones,
so the 25 skin joints, bind transforms and helper parenting are unchanged.
"""
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from hero_mesh import (
    PELVIS, TORSO, HEAD, ARM_UL, ARM_LL, ARM_UR, ARM_LR,
    THIGH_L, SHIN_L, THIGH_R, SHIN_R, blend,
)
from hero_v2_atlas import uv, uv_frame, uv_brow, REGIONS, BROW_RECT, W, H
from hero_v2_parts import (
    loft, ellipsoid_custom, tube, panel, box, ring_tube,
    w_torso_y, w_leg_y, w_arm_y, w_shoulder, w_neck_y, smooth, clamp,
)
from hero_phase3_rig import WRIST_L, WRIST_R, FINGER_BASES

FACE_RECT = (0, 0, 512, 512)       # planar face decal (overwrites old body face)
FACE_X = 0.133                     # metres across half the face decal
FACE_TOP = 0.838                   # world y at decal top
FACE_SPAN = 0.266                  # metres covered by the decal
SKIN_RGB = (201, 138, 99)


def _se(v, e):
    return math.copysign(abs(v) ** e, v)


def uv_face(x, y):
    u = clamp(0.5 + x / FACE_SPAN, 0.0, 0.9998)
    v = clamp((FACE_TOP - y) / FACE_SPAN, 0.0, 0.9998)
    x0, y0, x1, y1 = FACE_RECT
    return ((x0 + u * (x1 - x0)) / W, (y0 + v * (y1 - y0)) / H)


def _skin(u, v):
    return uv('skin', u, v)


def _hair(u, v):
    return uv('hair', u, v)


# ===================================================================== profiles
# (y, rx, rz_front, rz_back, cz)
TORSO_T = [
    (0.070, 0.128, 0.088, 0.090, 0.000),
    (0.100, 0.123, 0.086, 0.088, 0.000),
    (0.135, 0.118, 0.083, 0.085, 0.001),
    (0.165, 0.114, 0.081, 0.083, 0.001),
    (0.215, 0.121, 0.085, 0.087, 0.002),
    (0.270, 0.131, 0.092, 0.093, 0.004),
    (0.320, 0.140, 0.099, 0.095, 0.006),
    (0.365, 0.148, 0.107, 0.095, 0.008),
    (0.410, 0.152, 0.099, 0.091, 0.004),
    (0.442, 0.149, 0.086, 0.084, 0.000),
    (0.466, 0.124, 0.075, 0.075, -0.004),
    (0.480, 0.094, 0.066, 0.066, -0.006),
    (0.493, 0.070, 0.060, 0.062, -0.008),
]


def _interp(table, y):
    if y <= table[0][0]:
        return table[0][1:]
    if y >= table[-1][0]:
        return table[-1][1:]
    for i in range(len(table) - 1):
        y0, y1 = table[i][0], table[i + 1][0]
        if y0 <= y <= y1:
            t = (y - y0) / (y1 - y0)
            return tuple(table[i][k] + (table[i + 1][k] - table[i][k]) * t for k in range(1, len(table[i])))
    return table[-1][1:]


def torso_at(y):
    return _interp(TORSO_T, y)


def torso_point(y, a, off=0.0):
    rx, rzf, rzb, cz = torso_at(y)
    sa, ca = _se(math.sin(a), 0.92), _se(math.cos(a), 0.92)
    rz = rzf if ca >= 0 else rzb
    return ((rx + off) * sa, y, cz + (rz + off) * ca)


def torso_front_z(y, x, off=0.0):
    rx, rzf, _, cz = torso_at(y)
    rx += off
    rz = rzf + off
    sa = min(1.0, abs(x) / max(rx, 1e-5)) ** (1.0 / 0.92)
    ca = max(0.0, 1.0 - sa * sa) ** 0.5
    return cz + rz * (ca ** 0.92)


def _ring(y, rx, rzf, rzb, cz, w, cx=0.0):
    return {'y': y, 'cx': cx, 'cz': cz, 'rx': rx, 'rz': rzf, 'rzb': rzb, 'w': w}


def loft_fb(m, rings, seg, region, uv_fn=None, superellipse=0.92, cap_bottom=False, cap_top=False,
            v0=0.04, v1=0.96, rep_u=1.0):
    """Loft with separate front/back depth per ring (ring dicts carry rz + rzb)."""
    idx = []
    n = len(rings)
    for j, r in enumerate(rings):
        v = r.get('v', v0 + (v1 - v0) * (j / max(1, n - 1)))
        ids = []
        for i in range(seg):
            u = i / seg
            a = 2 * math.pi * u
            sa, ca = _se(math.sin(a), superellipse), _se(math.cos(a), superellipse)
            rz = r['rz'] if ca >= 0 else r.get('rzb', r['rz'])
            w = r.get('w')
            x = r.get('cx', 0.0) + r['rx'] * sa
            z = r.get('cz', 0.0) + rz * ca
            tuv = uv_fn(u, v, j, i) if uv_fn else uv(region, u * rep_u, v)
            ids.append(m.add_vert((x, r['y'], z), tuv, w))
        idx.append(ids)
    for j in range(n - 1):
        lo, hi = idx[j], idx[j + 1]
        for i in range(seg):
            k = (i + 1) % seg
            m.add_quad(lo[i], lo[k], hi[k], hi[i])
    for cap, j in ((cap_bottom, 0), (cap_top, n - 1)):
        if not cap:
            continue
        r = rings[j]
        c = m.add_vert((r.get('cx', 0.0), r['y'], r.get('cz', 0.0)),
                       uv_fn(0.5, v0 if j == 0 else v1, j, 0) if uv_fn else uv(region, 0.5, v0 if j == 0 else v1),
                       r['w'])
        for i in range(seg):
            k = (i + 1) % seg
            m.add_face(c, idx[j][i], idx[j][k])
    return idx


def partial_loft(m, rings, a0, a1, region, seg=6, u0=0.2, u1=0.8, superellipse=0.92):
    """Patch over an angular slice [a0, a1] (radians) of the same ring dicts."""
    idx = []
    n = len(rings)
    for j, r in enumerate(rings):
        v = 0.05 + 0.9 * (j / max(1, n - 1))
        ids = []
        for i in range(seg + 1):
            u = i / seg
            a = a0 + (a1 - a0) * u
            sa, ca = _se(math.sin(a), superellipse), _se(math.cos(a), superellipse)
            rz = r['rz'] if ca >= 0 else r.get('rzb', r['rz'])
            x = r.get('cx', 0.0) + r['rx'] * sa
            z = r.get('cz', 0.0) + rz * ca
            ids.append(m.add_vert((x, r['y'], z), uv(region, u0 + (u1 - u0) * u, v), r['w']))
        idx.append(ids)
    for j in range(n - 1):
        lo, hi = idx[j], idx[j + 1]
        for i in range(seg):
            m.add_quad(lo[i], lo[i + 1], hi[i + 1], hi[i])
    return idx


def loft_z(m, sections, region, weights, seg=14, superellipse=0.85, cap_end=True,
           u0=0.1, u1=0.9, v0=0.05, v1=0.95):
    """Loft along z: sections are (z, cx, cy, rx, ry)."""
    idx = []
    n = len(sections)
    for j, (z, cx, cy, rx, ry) in enumerate(sections):
        v = v0 + (v1 - v0) * (j / max(1, n - 1))
        ids = []
        for i in range(seg):
            u = i / seg
            a = 2 * math.pi * u
            x = cx + rx * _se(math.cos(a), superellipse)
            y = cy + ry * _se(math.sin(a), superellipse)
            ids.append(m.add_vert((x, y, z), uv(region, u0 + (u1 - u0) * u * 0 + (u1 - u0) * (i / seg), v), weights))
        idx.append(ids)
    for j in range(n - 1):
        lo, hi = idx[j], idx[j + 1]
        for i in range(seg):
            k = (i + 1) % seg
            m.add_quad(lo[i], lo[k], hi[k], hi[i])
    for cap, j in ((True, 0), (cap_end, n - 1)):
        if not cap:
            continue
        z, cx, cy, rx, ry = sections[j]
        c = m.add_vert((cx, cy, z), uv(region, 0.5, v0 if j == 0 else v1), weights)
        for i in range(seg):
            k = (i + 1) % seg
            m.add_face(c, idx[j][i], idx[j][k])
    return idx


# ===================================================================== head
HEAD_RINGS = [
    # (y, rx, zf, zb, cz)
    (0.592, 0.016, 0.031, 0.026, 0.047),
    (0.600, 0.028, 0.044, 0.036, 0.040),
    (0.613, 0.042, 0.058, 0.047, 0.028),
    (0.630, 0.056, 0.069, 0.060, 0.017),
    (0.650, 0.066, 0.078, 0.070, 0.009),
    (0.673, 0.074, 0.083, 0.081, 0.003),
    (0.696, 0.079, 0.085, 0.091, 0.001),
    (0.720, 0.0795, 0.082, 0.098, -0.002),
    (0.745, 0.077, 0.078, 0.100, -0.004),
    (0.775, 0.070, 0.070, 0.094, -0.006),
    (0.805, 0.056, 0.054, 0.080, -0.008),
    (0.827, 0.032, 0.032, 0.050, -0.008),
    (0.834, 0.008, 0.008, 0.012, -0.008),
]
HEAD_TABLE = [(r[0], r[1], r[2], r[3], r[4]) for r in HEAD_RINGS]


def head_at(y):
    return _interp(HEAD_TABLE, y)


def head_surface(a, y, off=0.0):
    rx, zf, zb, cz = head_at(y)
    sa, ca = _se(math.sin(a), 0.92), _se(math.cos(a), 0.88)
    zr = (zf if ca >= 0 else zb)
    return ((rx + off) * sa, y, cz + (zr + off) * ca)


def face_z(x, y):
    rx, zf, _, cz = head_at(y)
    sa = min(1.0, abs(x) / max(rx, 1e-4)) ** (1.0 / 0.92)
    ca = max(0.0, 1.0 - sa * sa) ** 0.5
    return cz + zf * (ca ** 0.88)


def _face_push(x, y):
    """Small sculpted relief: brow ridge, lip volume, chin projection."""
    z = 0.0
    z += 0.0036 * math.exp(-(x / 0.017) ** 2) * math.exp(-((y - 0.6525) / 0.0065) ** 2)   # lips
    z += 0.0012 * math.exp(-(x / 0.050) ** 2) * math.exp(-((y - 0.7245) / 0.0060) ** 2)   # brow ridge
    z += 0.0035 * math.exp(-(x / 0.016) ** 2) * math.exp(-((y - 0.6090) / 0.0110) ** 2)   # chin
    return z


def add_viper_head_p2(m, cfg):
    w = [(HEAD, 1.0)]
    seg = 30
    idx = []
    for j, (y, rx, zf, zb, cz) in enumerate(HEAD_RINGS):
        ids = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            p = head_surface(a, y)
            if p[2] > 0.04:
                p = (p[0], p[1], p[2] + _face_push(p[0], p[1]))
            ids.append(m.add_vert(p, uv_face(p[0], p[1]), w))
        idx.append(ids)
    for j in range(len(idx) - 1):
        lo, hi = idx[j], idx[j + 1]
        for i in range(seg):
            k = (i + 1) % seg
            m.add_quad(lo[i], lo[k], hi[k], hi[i])
    # caps
    c0 = m.add_vert((0.0, 0.587, 0.050), uv_face(0.0, 0.587), w)
    for i in range(seg):
        k = (i + 1) % seg
        m.add_face(c0, idx[0][k], idx[0][i])
    c1 = m.add_vert((0.0, 0.837, -0.008), uv_face(0.0, 0.837), w)
    for i in range(seg):
        k = (i + 1) % seg
        m.add_face(c1, idx[-1][i], idx[-1][k])

    # ears
    for side in (1, -1):
        ellipsoid_custom(m, (side * 0.0765, 0.694, -0.002), (0.0068, 0.0200, 0.0115), 'skin', w,
                         lat_seg=5, lon_seg=8, uv_fn=lambda u, v: _skin(0.1 + 0.25 * u, 0.15 + 0.3 * v))
    # neck (skin continues down into the collar)
    neck = [
        _ring(0.444, 0.072, 0.064, 0.064, -0.014, w_neck_y(0.444)),
        _ring(0.488, 0.058, 0.054, 0.054, -0.011, w_neck_y(0.488)),
        _ring(0.535, 0.051, 0.050, 0.050, -0.007, w_neck_y(0.535)),
        _ring(0.585, 0.050, 0.051, 0.051, -0.002, w_neck_y(0.585)),
        _ring(0.630, 0.051, 0.053, 0.053, 0.002, w_neck_y(0.630)),
        _ring(0.660, 0.053, 0.052, 0.052, 0.004, w_neck_y(0.660)),
    ]
    loft_fb(m, neck, 14, 'skin', uv_fn=lambda u, v, j, i: _skin(0.2 + 0.5 * u, 0.30 + 0.35 * v))
    # sculpted nose: bridge, tip, alar wings
    nose_pts = [(0.0, 0.7120, 0.0785), (0.0, 0.7030, 0.0826), (0.0, 0.6940, 0.0868),
                (0.0, 0.6865, 0.0900), (0.0, 0.6812, 0.0918)]
    tube(m, nose_pts, [0.0015, 0.0032, 0.0042, 0.0050, 0.0053], 'skin', w, seg=8, cap=True,
         outward=(0, 0, 1), uv_fn=lambda t, a: _skin(0.3 + 0.25 * (0.5 + 0.5 * math.cos(2 * math.pi * a)), 0.55 + 0.2 * t))
    ellipsoid_custom(m, (0.0, 0.6806, 0.0912), (0.0054, 0.0044, 0.0052), 'skin', w, lat_seg=5, lon_seg=10,
                     uv_fn=lambda u, v: _skin(0.35, 0.55 + 0.15 * v))
    for side in (1, -1):
        ellipsoid_custom(m, (side * 0.0062, 0.6778, 0.0878), (0.0031, 0.0027, 0.0036), 'skin', w,
                         lat_seg=4, lon_seg=8, uv_fn=lambda u, v: _skin(0.35, 0.62 + 0.1 * v))
    # lips: small volumes picked up by the rose lip paint in the eye sub-rect
    ellipsoid_custom(m, (0.0004, 0.6542, 0.0896), (0.0165, 0.0032, 0.0042), None, w, lat_seg=4, lon_seg=10,
                     uv_fn=lambda u, v: _skin(0.35, 0.25) if False else uv('eyes', 0.25 + 0.5 * abs(2 * u - 1) * 0.0 + 0.5 * u * 0 + 0.5 * u, 0.2 + 0.55 * v))
    ellipsoid_custom(m, (0.0006, 0.6488, 0.0890), (0.0142, 0.0040, 0.0046), None, w, lat_seg=4, lon_seg=10,
                     uv_fn=lambda u, v: uv('eyes', 0.2 + 0.6 * u, 0.75 - 0.45 * v))
    # upper lash lines as thin sculpted strips on the face surface (hooded, winged)
    lash_eyes = [(-1.0, -0.0315), (1.0, 0.0315)]
    for sgn, ex in lash_eyes:
        pts = []
        rad = []
        edge = [(-0.0130, -0.0008), (-0.0070, 0.0036), (0.0010, 0.0046), (0.0078, 0.0036),
                (0.0128, 0.0020), (0.0168, 0.0040)]
        for k, (dx, dy) in enumerate(edge):
            px = ex + sgn * dx
            py = 0.7035 + dy
            pts.append((px, py, face_z(px, py) + _face_push(px, py) + 0.0013))
            rad.append(0.0017 if k in (1, 2, 3) else (0.0013 if k in (0, 4) else 0.0005))
        tube(m, pts, rad, 'frame', w, seg=5, cap=True, outward=(0, 0, 1),
             uv_fn=lambda t, a: uv_brow(0.2 + 0.5 * ((a + 1) % 1), 0.25 + 0.3 * t))


# ===================================================================== hair
HAIRLINE = [(0, 0.772), (20, 0.771), (40, 0.758), (58, 0.735), (76, 0.704), (96, 0.670),
            (118, 0.652), (145, 0.640), (180, 0.632)]


def _hairline_y(a_deg):
    a = abs((a_deg + 180.0) % 360.0 - 180.0)
    for i in range(len(HAIRLINE) - 1):
        d0, y0 = HAIRLINE[i]
        d1, y1 = HAIRLINE[i + 1]
        if d0 <= a <= d1:
            t = (a - d0) / (d1 - d0)
            t = t * t * (3 - 2 * t)
            return y0 + (y1 - y0) * t
    return HAIRLINE[-1][1]


def add_viper_hair_p2(m, cfg):
    w = [(HEAD, 1.0)]
    seg = 30
    rows = 9
    idx = []
    for j in range(rows):
        t = j / (rows - 1.0)
        ids = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            deg = math.degrees(a)
            y0 = _hairline_y(deg)
            # crown converges slightly behind the top of the head
            top_y = 0.8425 - 0.006 * (0.5 - 0.5 * math.cos(a))
            y = y0 + (top_y - y0) * (t ** 0.92)
            th = 0.0055 + 0.0095 * math.sin(math.pi * min(1.0, t * 1.08)) + 0.0035 * t
            p = head_surface(a, min(y, 0.834), th)
            p = (p[0], y if y > 0.834 else p[1], p[2])
            ids.append(m.add_vert(p, _hair((i / seg + 0.5) % 1.0, 0.06 + 0.62 * (1.0 - t)), w))
        idx.append(ids)
    for j in range(rows - 1):
        lo, hi = idx[j], idx[j + 1]
        for i in range(seg):
            k = (i + 1) % seg
            m.add_quad(lo[i], lo[k], hi[k], hi[i])
    ctop = m.add_vert((0.0, 0.8455, -0.010), _hair(0.5, 0.06), w)
    for i in range(seg):
        k = (i + 1) % seg
        m.add_face(ctop, idx[-1][i], idx[-1][k])

    def strand(x, y, lift=0.0):
        return (x, y, face_z(x, y) + lift)

    # side-swept fringe from a part on her right, hugging the forehead
    fringe = [
        ([-0.036, -0.014, 0.014, 0.042, 0.062], [0.7935, 0.7895, 0.7815, 0.7690, 0.7510], [0.0076, 0.0096, 0.0088, 0.0072, 0.0030]),
        ([-0.046, -0.018, 0.016, 0.044], [0.8025, 0.7985, 0.7905, 0.7775], [0.0072, 0.0086, 0.0076, 0.0032]),
        ([-0.050, -0.062, -0.070], [0.7910, 0.7720, 0.7510], [0.0070, 0.0060, 0.0028]),
    ]
    for xs, ys, rs in fringe:
        pts = [strand(x, y, 0.0040 + 0.0022 * (1 - i / max(1, len(xs) - 1))) for i, (x, y) in enumerate(zip(xs, ys))]
        tube(m, pts, rs, 'hair', w, seg=7, cap=True, outward=(0, 0, 1),
             uv_fn=lambda t, a: _hair((a + 0.5) % 1.0, 0.10 + 0.74 * t))
    # nape roll closes the cap edge onto the neck
    ellipsoid_custom(m, (0.0, 0.6380, -0.0730), (0.050, 0.020, 0.023), 'hair', w, lat_seg=5, lon_seg=12,
                     uv_fn=lambda u, v: _hair(u, 0.35 + 0.4 * v))
    # combed-back root strands converging into the tie
    for dx in (-0.040, -0.020, 0.0, 0.020, 0.040):
        pts = [(dx * 0.6, 0.8430 - abs(dx) * 0.25, 0.004 + abs(dx) * 0.10),
               (dx, 0.8470 - abs(dx) * 0.30, -0.032),
               (dx, 0.8340 - abs(dx) * 0.25, -0.066),
               (dx * 0.55, 0.8130 - abs(dx) * 0.10, -0.090)]
        tube(m, pts, [0.0048, 0.0078, 0.0088, 0.0062], 'hair', w, seg=6, cap=True, outward=(dx * 6.0, 0.4, -0.4),
             uv_fn=lambda t, a: _hair((a + 0.5) % 1.0, 0.08 + 0.6 * t))
    # ponytail: high tie at the back of the crown, one controlled S-curve
    tail = [(0.000, 0.8040, -0.0960), (0.000, 0.8160, -0.1280), (0.003, 0.8000, -0.1650),
            (0.007, 0.7450, -0.1960), (0.008, 0.6720, -0.2110), (0.004, 0.5920, -0.2050),
            (-0.002, 0.5240, -0.1880), (-0.005, 0.4870, -0.1730)]
    rads = [0.024, 0.033, 0.041, 0.045, 0.043, 0.035, 0.022, 0.008]
    tube(m, tail, rads, 'hair', w, seg=10, cap=True, outward=(0, 0, -1),
         uv_fn=lambda t, a: _hair((a + 0.5) % 1.0, 0.06 + 0.9 * t))
    # two loose face-framing wisps at the tail end (silhouette of follow-through)
    for dx, dz in ((0.012, 0.010), (-0.011, -0.006)):
        pts = [(0.003, 0.630, -0.208 + dz), (0.006 + dx * 0.6, 0.560, -0.196 + dz), (0.004 + dx, 0.505, -0.180 + dz)]
        tube(m, pts, [0.012, 0.008, 0.003], 'hair', w, seg=6, cap=True, outward=(dx * 8, 0, -1),
             uv_fn=lambda t, a: _hair((a + 0.5) % 1.0, 0.3 + 0.6 * t))
    # visible teal hair tie around the tail root and its knot
    w_tie = [(HEAD, 1.0)]
    ring_tube(m, (0.0, 0.8070, -0.1030), 0.0310, 0.0078, 'rib', w_tie, axis='z', seg=14, tube_seg=5)
    ellipsoid_custom(m, (0.003, 0.7860, -0.0975), (0.0095, 0.0090, 0.0085), 'rib', w_tie, lat_seg=4, lon_seg=8,
                     uv_fn=lambda u, v: uv('rib', 0.2 + 0.6 * u, 0.3 + 0.4 * v))


# ===================================================================== torso / top
def _torso_w(y, x, z, u, v):
    return w_torso_y(y)


TOP_RINGS = [
    # y, off_x, off_front, off_back, region
    (0.186, 0.0045, 0.0045, 0.0045),
    (0.190, 0.0095, 0.0100, 0.0095),
    (0.202, 0.0100, 0.0105, 0.0100),
    (0.240, 0.0100, 0.0105, 0.0100),
    (0.285, 0.0105, 0.0115, 0.0105),
    (0.325, 0.0115, 0.0150, 0.0105),
    (0.360, 0.0120, 0.0170, 0.0105),
    (0.392, 0.0110, 0.0140, 0.0100),
    (0.420, 0.0100, 0.0105, 0.0095),
    (0.442, 0.0095, 0.0100, 0.0090),
    (0.455, 0.0085, 0.0090, 0.0085),
    (0.464, 0.0060, 0.0065, 0.0060),
    (0.472, 0.0025, 0.0030, 0.0025),
]


def shell_r(y, off=0.0):
    """Outer top-shell radius at y (matches the lofted shell)."""
    for i in range(len(TOP_RINGS) - 1):
        y0, y1 = TOP_RINGS[i][0], TOP_RINGS[i + 1][0]
        if y0 <= y <= y1:
            t = (y - y0) / (y1 - y0)
            ox = TOP_RINGS[i][1] + (TOP_RINGS[i + 1][1] - TOP_RINGS[i][1]) * t
            of = TOP_RINGS[i][2] + (TOP_RINGS[i + 1][2] - TOP_RINGS[i][2]) * t
            ob = TOP_RINGS[i][3] + (TOP_RINGS[i + 1][3] - TOP_RINGS[i][3]) * t
            rx, rzf, rzb, cz = torso_at(y)
            return rx + ox + off, rzf + of + off, rzb + ob + off, cz
    rx, rzf, rzb, cz = torso_at(clamp(y, 0.186, 0.472))
    return rx + 0.003 + off, rzf + 0.003 + off, rzb + 0.003 + off, cz


def shell_front_z(y, x, off=0.0):
    rx, rzf, _, cz = shell_r(y, off)
    sa = min(1.0, abs(x) / max(rx, 1e-5)) ** (1.0 / 0.92)
    ca = max(0.0, 1.0 - sa * sa) ** 0.5
    return cz + rzf * (ca ** 0.92)



def add_viper_torso_p2(m, cfg):
    # 1. bare midriff / body core (skin continues from hips through the waist)
    ys = [0.070, 0.100, 0.135, 0.165, 0.215, 0.270, 0.320, 0.365, 0.410, 0.442, 0.466, 0.480, 0.493]
    rings = []
    for y in ys:
        rx, rzf, rzb, cz = torso_at(y)
        rings.append(_ring(y, rx, rzf, rzb, cz, w_torso_y(y)))
    loft_fb(m, rings, 18, 'skin', superellipse=0.92, cap_top=False,
            uv_fn=lambda u, v, j, i: _skin(0.3 + 0.4 * u, 0.36 + 0.34 * v))

    # 2. fitted cropped teal zip top: hem lip -> bust -> shoulder -> neckline
    tro = []
    for y, ox, of, ob in TOP_RINGS:
        rx, rzf, rzb, cz = torso_at(y)
        tro.append(_ring(y, rx + ox, rzf + of, rzb + ob, cz, w_torso_y(y)))
    tro.append(_ring(0.480, 0.076, 0.062, 0.062, -0.007, w_torso_y(0.480)))
    tro.append(_ring(0.492, 0.060, 0.054, 0.054, -0.008, w_torso_y(0.492)))
    loft_fb(m, tro, 20, 'hoodie', uv_fn=lambda u, v, j, i: uv('hoodie', u, 0.05 + 0.9 * v))


    # cropped hem band: rolled, fitted, with visible thickness (bright teal trim)
    hem = []
    for y, off in ((0.180, 0.0040), (0.1845, 0.0115), (0.190, 0.0130), (0.201, 0.0130), (0.2055, 0.0105)):
        rx, rzf, rzb, cz = torso_at(y)
        hem.append(_ring(y, rx + off, rzf + off + 0.0008, rzb + off, cz, w_torso_y(y)))
    loft_fb(m, hem, 20, 'rib', uv_fn=lambda u, v, j, i: uv('rib', u, 0.1 + 0.8 * v))

    # contoured dark side panels hugging the shell
    for a0, a1 in ((math.radians(56), math.radians(124)), (math.radians(236), math.radians(304))):
        pr = []
        for y, ox, of, ob in TOP_RINGS[2:12]:
            rx, rzf, rzb, cz = torso_at(y)
            pr.append(_ring(y, rx + ox + 0.0022, rzf + of + 0.0022, rzb + ob + 0.0022, cz, w_torso_y(y)))
        partial_loft(m, pr, a0, a1, 'tank', seg=5, u0=0.15, u1=0.85)

    # mock-neck collar band with a rolled top edge
    col = [
        _ring(0.470, 0.0700, 0.0650, 0.0650, -0.007, w_torso_y(0.470)),
        _ring(0.482, 0.0610, 0.0560, 0.0560, -0.008, w_torso_y(0.482)),
        _ring(0.496, 0.0570, 0.0530, 0.0530, -0.008, w_torso_y(0.496)),
        _ring(0.502, 0.0582, 0.0542, 0.0542, -0.008, w_torso_y(0.502)),
        _ring(0.508, 0.0562, 0.0518, 0.0518, -0.007, w_torso_y(0.506)),
        _ring(0.498, 0.0488, 0.0482, 0.0482, -0.0085, w_neck_y(0.498)),
    ]
    loft_fb(m, col, 14, 'rib', uv_fn=lambda u, v, j, i: uv('rib', u, 0.1 + 0.8 * v))

    # diagonal zip seam: collar (her left) -> opposite hem, raised tape + steel teeth
    def zip_xy(t):
        y = 0.461 + (0.190 - 0.461) * t
        x = 0.034 - 0.086 * t - 0.010 * math.sin(math.pi * t)
        return x, y

    tape_pts, tooth_pts = [], []
    n = 14
    for k in range(n):
        t = k / (n - 1.0)
        x, y = zip_xy(t)
        z = shell_front_z(y, x, 0.0022)
        tape_pts.append((x, y, z))
        tooth_pts.append((x, y, z + 0.0034))
    tube(m, tape_pts, 0.0078, 'tank', [(TORSO, 1.0)], seg=6, cap=True, outward=(0, 0, 1),
         uv_fn=lambda t, a: uv('tank', 0.3 + 0.4 * t, 0.15 + 0.3 * ((a + 1) % 1)))
    tube(m, tooth_pts, 0.0028, 'metal', [(TORSO, 1.0)], seg=5, cap=True, outward=(0, 0, 1),
         uv_fn=lambda t, a: uv('metal', 0.05 + 0.12 * t, 0.15 + 0.2 * ((a + 1) % 1)))
    # a readable stitched seam parallel to the zip on the chest (teal-on-teal relief)
    seam_pts = []
    for k in range(10):
        t = 0.06 + 0.84 * k / 9.0
        x, y = zip_xy(t)
        seam_pts.append((x - 0.014, y, shell_front_z(y, x - 0.014, 0.0018)))
    tube(m, seam_pts, 0.0030, 'rib', [(TORSO, 1.0)], seg=5, cap=True, outward=(0, 0, 1),
         uv_fn=lambda t, a: uv('rib', 0.2 + 0.5 * t, 0.3 + 0.2 * ((a + 1) % 1)))
    # one contrasting amber zip pull + steel slider on the zip line
    xt, yt = zip_xy(0.355)
    zt = shell_front_z(yt, xt, 0.0062)
    box(m, (xt, yt, zt + 0.001), (0.016, 0.022, 0.008), 'metal', [(TORSO, 1.0)], uv_rect=(0.05, 0.1, 0.30, 0.6))
    box(m, (xt - 0.001, yt - 0.028, zt + 0.004), (0.0105, 0.034, 0.0065), 'frame', [(TORSO, 1.0)], rot_y=-0.05)
    ellipsoid_custom(m, (xt - 0.0015, yt - 0.010, zt + 0.0045), (0.0050, 0.0055, 0.0042), 'frame',
                     [(TORSO, 1.0)], lat_seg=4, lon_seg=8, uv_fn=lambda u, v: uv_frame(0.3 + 0.4 * u, 0.2 + 0.5 * v))


# ===================================================================== pack + straps
def add_viper_pack_p2(m, cfg):
    def tw(y):
        return w_torso_y(y)
    cz = -0.168
    body = [
        _ring(0.170, 0.096, 0.046, 0.050, cz, w_torso_y(0.17)),
        _ring(0.188, 0.114, 0.056, 0.060, cz, w_torso_y(0.19)),
        _ring(0.222, 0.124, 0.062, 0.066, cz, w_torso_y(0.22)),
        _ring(0.300, 0.127, 0.062, 0.068, cz, w_torso_y(0.30)),
        _ring(0.382, 0.122, 0.058, 0.064, cz, w_torso_y(0.38)),
        _ring(0.424, 0.106, 0.050, 0.055, cz, w_torso_y(0.42)),
        _ring(0.444, 0.078, 0.038, 0.042, cz, w_torso_y(0.44)),
    ]
    loft_fb(m, body, 18, 'tank', superellipse=0.74, cap_bottom=True, cap_top=True,
            uv_fn=lambda u, v, j, i: uv('tank', 0.1 + 0.8 * u, 0.08 + 0.84 * v))
    # rear pocket, flap and amber webbing stripe
    box(m, (0.0, 0.246, cz - 0.070), (0.148, 0.118, 0.024), 'hoodie', tw(0.246), uv_rect=(0.1, 0.1, 0.9, 0.9))
    box(m, (0.0, 0.292, cz - 0.078), (0.158, 0.042, 0.026), 'leather', tw(0.292), uv_rect=(0.1, 0.1, 0.9, 0.6))
    box(m, (0.0, 0.235, cz - 0.084), (0.020, 0.112, 0.008), 'frame', tw(0.235), uv_rect=(0.1, 0.1, 0.9, 0.9))
    box(m, (0.0, 0.268, cz - 0.087), (0.030, 0.018, 0.009), 'leather', tw(0.268))
    # top grab handle
    tube(m, [(-0.046, 0.440, cz + 0.010), (-0.028, 0.450, cz + 0.012), (0.028, 0.450, cz + 0.012), (0.046, 0.440, cz + 0.010)],
         0.0075, 'leather', tw(0.450), seg=6, cap=True, outward=(0, 1, 0),
         uv_fn=lambda t, a: uv('leather', 0.1 + 0.8 * t, 0.2 + 0.5 * ((a + 1) % 1)))
    # side bottle pockets
    for side in (1, -1):
        ellipsoid_custom(m, (side * 0.130, 0.236, cz + 0.004), (0.022, 0.072, 0.052), 'leather', tw(0.236),
                         lat_seg=5, lon_seg=10, uv_fn=lambda u, v: uv('leather', 0.1 + 0.7 * u, 0.1 + 0.8 * v))
        box(m, (side * 0.134, 0.286, cz + 0.004), (0.020, 0.020, 0.076), 'rib', tw(0.286), uv_rect=(0.1, 0.1, 0.9, 0.9))
    # shoulder straps fitted to the torso: behind shoulder -> over the top -> chest -> under arm
    for side in (1, -1):
        path = []
        ys = [0.396, 0.428, 0.450, 0.466, 0.472, 0.460, 0.440, 0.415, 0.375, 0.335, 0.295, 0.255, 0.215, 0.192, 0.183]
        zback = [-0.094, -0.066, -0.036]
        xs = [0.070, 0.078, 0.083, 0.085, 0.085, 0.085, 0.086, 0.089, 0.093, 0.095, 0.094, 0.092, 0.091, 0.093, 0.095]
        for k, y in enumerate(ys):
            x = side * xs[k]
            if k < 3:
                z = zback[k]
            elif k == len(ys) - 1:
                z = shell_front_z(y, x, 0.0015)
            else:
                z = shell_front_z(y, x, 0.0075 + (0.002 if 0.32 <= y <= 0.40 else 0.0) + (0.0035 if k < 8 else 0.0))
            path.append((x, y, z))
        # under-arm return to the pack base
        path.append((side * 0.122, 0.172, -0.012))
        path.append((side * 0.112, 0.176, -0.070))
        path.append((side * 0.098, 0.196, -0.118))
        ws = [w_torso_y(p[1]) for p in path]
        tube(m, path, 0.0115, 'leather', ws, seg=8, cap=True, outward=(side * 0.4, 0.1, 0.9),
             uv_fn=lambda t, a: uv('leather', 0.1 + 0.8 * ((a + 1) % 1), 0.08 + 0.84 * t))
        # padded shoulder section
        ellipsoid_custom(m, (side * 0.0855, 0.4760, 0.022), (0.018, 0.0095, 0.048), 'leather', w_torso_y(0.476),
                         lat_seg=5, lon_seg=10, uv_fn=lambda u, v: uv('leather', 0.1 + 0.8 * u, 0.15 + 0.6 * v))
        # chest adjuster buckle
        xb, yb = side * 0.092, 0.412
        box(m, (xb, yb, shell_front_z(yb, xb, 0.0125)), (0.032, 0.022, 0.012), 'frame', w_torso_y(yb),
            uv_rect=(0.1, 0.1, 0.9, 0.9))
        # teal edge piping along the chest strap
        pipe = [(side * 0.093 + side * 0.011, y, shell_front_z(y, side * 0.093 + side * 0.011, 0.0085))
                for y in (0.400, 0.360, 0.320, 0.280, 0.240, 0.205)]
        tube(m, pipe, 0.0028, 'rib', w_torso_y(0.3), seg=5, cap=True, outward=(0, 0, 1),
             uv_fn=lambda t, a: uv('rib', 0.1 + 0.7 * t, 0.3 + 0.2 * ((a + 1) % 1)))
    # sternum strap with a small clip
    ys_ = 0.372
    pts = []
    for k in range(9):
        x = -0.094 + 0.188 * k / 8.0
        pts.append((x, ys_ - 0.010 * (abs(x) / 0.094) ** 2, shell_front_z(ys_, x, 0.0145)))
    tube(m, pts, 0.0090, 'leather', w_torso_y(ys_), seg=6, cap=True, outward=(0, 0, 1),
         uv_fn=lambda t, a: uv('leather', 0.1 + 0.8 * t, 0.2 + 0.5 * ((a + 1) % 1)))
    box(m, (0.0, ys_ - 0.006, shell_front_z(ys_, 0.0, 0.0180)), (0.028, 0.020, 0.012), 'metal', w_torso_y(ys_),
        uv_rect=(0.05, 0.1, 0.30, 0.6))


# ===================================================================== arms, sleeves, hands
def add_viper_arms_p2(m, cfg):
    for side in (1, -1):
        cx0 = side * 0.250
        wf = lambda y, x, z, u, v, s=side: w_arm_y(y, s)

        def armw(y, cx, s=side):
            if y >= 0.300:
                return w_shoulder((cx, y, 0.0), s, 0.22, 0.90)
            return w_arm_y(y, s)
        # arm skin: continuous from inside the torso/sleeve through elbow to wrist
        arm = [
            (0.452, side * 0.164, 0.050, 0.052),
            (0.432, side * 0.190, 0.049, 0.050),
            (0.410, side * 0.208, 0.048, 0.050),
            (0.375, side * 0.226, 0.047, 0.048),
            (0.330, side * 0.240, 0.043, 0.045),
            (0.285, side * 0.247, 0.040, 0.042),
            (0.240, side * 0.250, 0.0385, 0.0405),
            (0.185, side * 0.250, 0.0355, 0.0375),
            (0.135, side * 0.250, 0.0335, 0.0370),
            (0.095, side * 0.250, 0.0350, 0.0380),
            (0.050, side * 0.250, 0.0378, 0.0398),
            (0.000, side * 0.250, 0.0355, 0.0368),
            (-0.050, side * 0.250, 0.0300, 0.0320),
            (-0.100, side * 0.250, 0.0258, 0.0294),
            (-0.135, side * 0.250, 0.0248, 0.0292),
        ]
        rings = [_ring(y, rx, rz, rz, 0.0, armw(y, cx), cx=cx) for y, cx, rx, rz in arm]
        loft_fb(m, rings, 12, 'skin', superellipse=0.95, cap_bottom=True,
                uv_fn=lambda u, v, j, i: _skin(0.25 + 0.45 * u, 0.08 + 0.55 * v))
        # shoulder-to-sleeve: one continuous fitted sleeve, no separate ring
        sl = [
            (0.489, side * 0.102, 0.030, 0.046),
            (0.478, side * 0.136, 0.042, 0.058),
            (0.459, side * 0.168, 0.052, 0.063),
            (0.432, side * 0.200, 0.057, 0.062),
            (0.392, side * 0.226, 0.055, 0.058),
            (0.348, side * 0.240, 0.0535, 0.0555),
            (0.300, side * 0.248, 0.0500, 0.0520),
            (0.230, side * 0.250, 0.0475, 0.0497),
            (0.150, side * 0.250, 0.0445, 0.0472),
            (0.075, side * 0.250, 0.0418, 0.0452),
            (0.010, side * 0.250, 0.0405, 0.0438),
            (-0.020, side * 0.250, 0.0398, 0.0432),
            (-0.030, side * 0.250, 0.0392, 0.0426),
            (-0.026, side * 0.250, 0.0350, 0.0380),
        ]
        srings = [_ring(y, rx, rz, rz, 0.0, armw(y, cx), cx=cx) for y, cx, rx, rz in sl]
        loft_fb(m, srings, 14, 'hoodie', superellipse=0.86, cap_bottom=True,
                uv_fn=lambda u, v, j, i: uv('hoodie', u, 0.05 + 0.9 * v))
        # rolled dark hem at the sleeve end, closing onto the warmer underneath
        trim = [
            (-0.004, side * 0.250, 0.0412, 0.0446),
            (-0.012, side * 0.250, 0.0428, 0.0464),
            (-0.030, side * 0.250, 0.0426, 0.0462),
            (-0.040, side * 0.250, 0.0408, 0.0444),
            (-0.034, side * 0.250, 0.0362, 0.0394),
        ]
        trings = [_ring(y, rx, rz, rz, 0.0, w_arm_y(y, side), cx=cx) for y, cx, rx, rz in trim]
        loft_fb(m, trings, 14, 'tank', superellipse=0.86,
                uv_fn=lambda u, v, j, i: uv('tank', u, 0.1 + 0.8 * v))
        # snug dark-teal forearm warmer, tucked up under the sleeve (no bare elbow band)
        fw = [
            (0.070, side * 0.250, 0.0400, 0.0428),
            (0.030, side * 0.250, 0.0400, 0.0422),
            (0.000, side * 0.250, 0.0382, 0.0402),
            (-0.050, side * 0.250, 0.0334, 0.0356),
            (-0.098, side * 0.250, 0.0296, 0.0332),
            (-0.120, side * 0.250, 0.0290, 0.0330),
        ]
        frings = [_ring(y, rx, rz, rz, 0.0, w_arm_y(y, side), cx=cx) for y, cx, rx, rz in fw]
        loft_fb(m, frings, 12, 'tank', superellipse=0.95,
                uv_fn=lambda u, v, j, i: uv('tank', u, 0.08 + 0.84 * v))
        # one bright rolled edge peeking below the sleeve hem
        et = [(-0.040, 0.0350, 0.0378), (-0.044, 0.0368, 0.0394), (-0.054, 0.0364, 0.0390), (-0.058, 0.0342, 0.0368)]
        erings = [_ring(y, rx, rz, rz, 0.0, w_arm_y(y, side), cx=side * 0.250) for y, rx, rz in et]
        loft_fb(m, erings, 12, 'rib', superellipse=0.95,
                uv_fn=lambda u, v, j, i: uv('rib', u, 0.1 + 0.8 * v))
        # fitted leather wrist cuff (conical, follows the wrist; blends to wrist helper)
        wc = [
            (-0.124, side * 0.250, 0.0288, 0.0330),
            (-0.128, side * 0.250, 0.0308, 0.0352),
            (-0.148, side * 0.250, 0.0318, 0.0384),
            (-0.160, side * 0.250, 0.0318, 0.0400),
            (-0.168, side * 0.250, 0.0308, 0.0398),
            (-0.164, side * 0.250, 0.0262, 0.0350),
        ]
        wrings = [_ring(y, rx, rz, rz, 0.001, w_arm_y(y, side), cx=cx) for y, cx, rx, rz in wc]
        loft_fb(m, wrings, 12, 'leather', superellipse=0.92,
                uv_fn=lambda u, v, j, i: uv('leather', u, 0.1 + 0.8 * v))
        # small teal band on the cuff
        tb = [(-0.132, 0.0312, 0.0356), (-0.134, 0.0322, 0.0366), (-0.142, 0.0322, 0.0370), (-0.144, 0.0312, 0.0360)]
        trings2 = [_ring(y, rx, rz, rz, 0.001, w_arm_y(y, side), cx=side * 0.250) for y, rx, rz in tb]
        loft_fb(m, trings2, 12, 'rib', superellipse=0.92,
                uv_fn=lambda u, v, j, i: uv('rib', u, 0.1 + 0.8 * v))
        add_viper_hand_p2(m, side)


def add_viper_hand_p2(m, side):
    """Wrist -> palm -> knuckles -> four relaxed curved fingers + thumb with web."""
    suffix = 'L' if side > 0 else 'R'
    bone = ARM_LL if side > 0 else ARM_LR
    w = [(bone, 1.0)]
    cx = side * 0.248
    v0 = len(m.pos)

    def huv(u, v):
        return _skin(0.3 + 0.35 * u, 0.10 + 0.50 * v)

    # continuous wrist -> palm -> rounded knuckle close
    palm = [
        (-0.105, cx + side * 0.001, 0.000, 0.0262, 0.0300),
        (-0.128, cx + side * 0.001, 0.000, 0.0272, 0.0314),
        (-0.150, cx + side * 0.000, 0.001, 0.0278, 0.0332),
        (-0.163, cx - side * 0.001, 0.003, 0.0272, 0.0368),
        (-0.178, cx - side * 0.002, 0.006, 0.0256, 0.0412),
        (-0.196, cx - side * 0.003, 0.006, 0.0240, 0.0430),
        (-0.212, cx - side * 0.004, 0.004, 0.0222, 0.0418),
        (-0.224, cx - side * 0.006, 0.003, 0.0190, 0.0392),
        (-0.230, cx - side * 0.007, 0.002, 0.0150, 0.0338),
        (-0.233, cx - side * 0.008, 0.001, 0.0085, 0.0200),
    ]
    pregs = [_ring(y, rx, rz, rz, cz, w, cx=cxc) for y, cxc, cz, rx, rz in palm]
    loft_fb(m, pregs, 14, 'skin', superellipse=0.82, cap_bottom=True, cap_top=True,
            uv_fn=lambda u, v, j, i: huv(u, v))
    # thenar mass + thumb web bridging palm to thumb
    ellipsoid_custom(m, (cx - side * 0.007, -0.1760, 0.0245), (0.0118, 0.0215, 0.0140), 'skin', w,
                     lat_seg=5, lon_seg=8, uv_fn=lambda u, v: huv(u, 0.25 + 0.3 * v))
    ellipsoid_custom(m, (cx - side * 0.012, -0.1885, 0.0345), (0.0085, 0.0105, 0.0085), 'skin', w,
                     lat_seg=4, lon_seg=8, uv_fn=lambda u, v: huv(u, 0.4 + 0.25 * v))
    v_palm_end = len(m.pos)
    m.wrist_spans.append((v0, v_palm_end, suffix))

    # relaxed curved fingers: cumulative bend toward the palm, knuckle bulges
    fingers = [
        ('index', 0.0330, -0.2150, 0.0820, 0.0088, 0.0048, 40.0, 0.0040),
        ('middle', 0.0152, -0.2175, 0.0900, 0.0092, 0.0012, 47.0, 0.0035),
        ('ring', -0.0032, -0.2160, 0.0850, 0.0086, -0.0022, 53.0, 0.0030),
        ('little', -0.0212, -0.2115, 0.0700, 0.0076, -0.0068, 57.0, 0.0025),
    ]
    for name, z_root, y_root, length, rad, splay, curl, inw in fingers:
        n = 9
        pts, rads = [], []
        px, py, pz = cx - side * inw, y_root, z_root
        pts.append((px, py, pz))
        rads.append(rad * 1.02)
        steps = n
        for k in range(1, steps + 1):
            t = k / steps
            th = math.radians(curl) * (t ** 1.35)
            ds = length * 0.94 / steps
            px -= side * math.sin(th) * ds
            py -= math.cos(th) * ds
            pz += splay * (t ** 1.5) / steps + 0.0020 * math.sin(math.pi * t) / steps
            pts.append((px, py, pz))
            prof = 1.0 + 0.10 * math.exp(-((t - 0.36) / 0.10) ** 2) + 0.07 * math.exp(-((t - 0.70) / 0.10) ** 2) - 0.27 * t ** 1.8
            rads.append(max(0.0056, rad * prof))
        # rounded tip
        d = np.array(pts[-1]) - np.array(pts[-2])
        d = d / (np.linalg.norm(d) or 1.0)
        pts.append(tuple(np.array(pts[-1]) + d * 0.0030))
        rads.append(rads[-1] * 0.62)
        pts.append(tuple(np.array(pts[-1]) + d * 0.0018))
        rads.append(rads[-1] * 0.34)
        vf0 = len(m.pos)
        tube(m, pts, rads, 'skin', w, seg=6, cap=True, outward=(0.35 * -side, 0, 1),
             uv_fn=lambda t, a, vv=(0.22, 0.66): huv(a, vv[0] + (vv[1] - vv[0]) * t))
        m.tag(vf0, len(m.pos), name + suffix, 1.0)
    # thumb: rooted in the thenar/web, pointing forward and curving down
    tpts = [(cx - side * 0.008, -0.1710, 0.0200), (cx - side * 0.016, -0.1790, 0.0330),
            (cx - side * 0.024, -0.1900, 0.0440), (cx - side * 0.030, -0.2030, 0.0500),
            (cx - side * 0.032, -0.2170, 0.0510), (cx - side * 0.030, -0.2290, 0.0475)]
    trad = [0.0140, 0.0132, 0.0122, 0.0110, 0.0096, 0.0066]
    vf0 = len(m.pos)
    tube(m, tpts, trad, 'skin', w, seg=6, cap=True, outward=(0.35 * -side, 0, 1),
         uv_fn=lambda t, a: huv(a, 0.12 + 0.42 * t))
    m.tag(vf0, len(m.pos), 'thumb' + suffix, 1.0)


# ===================================================================== shorts, legs, boots
def _shorts_w(y, side):
    k = smooth(-0.020, -0.150, y)
    th = THIGH_L if side > 0 else THIGH_R
    return blend((PELVIS, 1.0 - k), (th, k))


def add_viper_lower_p2(m, cfg):
    # 1. thick shorts waistband hugging the waist
    wb = [
        _ring(0.086, 0.1285, 0.0915, 0.0940, 0.000, w_torso_y(0.086)),
        _ring(0.094, 0.1330, 0.0980, 0.1005, 0.000, w_torso_y(0.094)),
        _ring(0.128, 0.1320, 0.0970, 0.0995, 0.000, w_torso_y(0.128)),
        _ring(0.138, 0.1275, 0.0925, 0.0945, 0.000, w_torso_y(0.138)),
    ]
    loft_fb(m, wb, 20, 'denim', superellipse=0.92, uv_fn=lambda u, v, j, i: uv('denim', u, 0.05 + 0.25 * v))
    # waistband topstitch piping
    ts = [
        _ring(0.1290, 0.1332, 0.0982, 0.1007, 0.000, w_torso_y(0.129)),
        _ring(0.1315, 0.1344, 0.0994, 0.1019, 0.000, w_torso_y(0.131)),
        _ring(0.1340, 0.1332, 0.0982, 0.1007, 0.000, w_torso_y(0.134)),
    ]
    loft_fb(m, ts, 20, 'rib', superellipse=0.92, uv_fn=lambda u, v, j, i: uv('rib', u, 0.1 + 0.3 * v))
    # drawcord tips at the front of the waistband
    for s in (1, -1):
        pts = [(s * 0.004, 0.128, 0.1025), (s * 0.011, 0.112, 0.1045), (s * 0.016, 0.094, 0.1010)]
        tube(m, pts, [0.0036, 0.0036, 0.0028], 'rib', w_torso_y(0.11), seg=5, cap=True, outward=(0, 0, 1),
             uv_fn=lambda t, a: uv('rib', 0.2 + 0.5 * t, 0.3 + 0.2 * ((a + 1) % 1)))
    box(m, (0.0, 0.130, 0.1035), (0.012, 0.010, 0.008), 'frame', w_torso_y(0.13))

    # 2. shorts body tapering from the waistband into the hips
    body = [
        _ring(0.142, 0.1265, 0.0915, 0.0935, 0.000, w_torso_y(0.142)),
        _ring(0.100, 0.1320, 0.0965, 0.0990, 0.000, w_torso_y(0.100)),
        _ring(0.050, 0.1440, 0.1030, 0.1065, 0.000, w_torso_y(0.050)),
        _ring(0.000, 0.1530, 0.1080, 0.1120, 0.000, w_torso_y(0.000)),
        _ring(-0.040, 0.1520, 0.1040, 0.1080, 0.000, w_torso_y(-0.040)),
        _ring(-0.078, 0.1420, 0.0940, 0.0970, 0.000, w_torso_y(-0.078)),
    ]
    loft_fb(m, body, 20, 'denim', superellipse=0.92, cap_bottom=True,
            uv_fn=lambda u, v, j, i: uv('denim', u, 0.08 + 0.84 * v))

    for side in (1, -1):
        th = THIGH_L if side > 0 else THIGH_R
        wf = lambda y, x, z, u, v, s=side: _shorts_w(y, s)
        # shorts leg: fitted, hem above mid-thigh with an inner lip
        leg = [
            (-0.040, side * 0.058, 0.000, 0.0840, 0.0960, 0.0980),
            (-0.080, side * 0.070, -0.002, 0.0850, 0.0930, 0.0960),
            (-0.125, side * 0.080, -0.002, 0.0825, 0.0885, 0.0905),
            (-0.182, side * 0.087, 0.000, 0.0785, 0.0825, 0.0845),
            (-0.236, side * 0.090, 0.001, 0.0762, 0.0782, 0.0797),
            (-0.262, side * 0.091, 0.001, 0.0770, 0.0792, 0.0807),
            (-0.270, side * 0.091, 0.001, 0.0690, 0.0710, 0.0725),
        ]
        lrings = [_ring(y, rx, rzf, rzb, cz, _shorts_w(y, side), cx=cx) for y, cx, cz, rx, rzf, rzb in leg]
        loft_fb(m, lrings, 16, 'denim', superellipse=0.92, cap_top=False,
                uv_fn=lambda u, v, j, i: uv('denim', u, 0.08 + 0.84 * v))
        # bright teal side stripe (sporty, fitted to the leg)
        stripe = []
        for y, cx, cz, rx, rzf, rzb in leg[1:6]:
            stripe.append(_ring(y, rx + 0.0018, rzf + 0.0018, rzb + 0.0018, cz, _shorts_w(y, side), cx=cx))
        a_mid = math.radians(90) if side > 0 else math.radians(270)
        partial_loft(m, stripe, a_mid - math.radians(7.0), a_mid + math.radians(7.0), 'rib', seg=2, u0=0.2, u1=0.8)
        # hem trim
        htrim = [
            _ring(-0.252, 0.0778, 0.0800, 0.0815, 0.001, _shorts_w(-0.252, side), cx=side * 0.0905),
            _ring(-0.266, 0.0782, 0.0804, 0.0819, 0.001, _shorts_w(-0.266, side), cx=side * 0.091),
            _ring(-0.272, 0.0760, 0.0782, 0.0797, 0.001, _shorts_w(-0.272, side), cx=side * 0.091),
        ]
        loft_fb(m, htrim, 16, 'tank', superellipse=0.92, uv_fn=lambda u, v, j, i: uv('tank', u, 0.1 + 0.5 * v))

        # 3. leg skin from inside the shorts through knee and calf to the boot
        legskin = [
            (-0.110, side * 0.088, 0.070, 0.080),
            (-0.170, side * 0.092, 0.066, 0.073),
            (-0.230, side * 0.095, 0.063, 0.068),
            (-0.290, side * 0.0965, 0.060, 0.066),
            (-0.360, side * 0.0985, 0.054, 0.060),
            (-0.420, side * 0.1000, 0.049, 0.054),
            (-0.460, side * 0.1010, 0.0475, 0.053),
            (-0.505, side * 0.1020, 0.050, 0.0575),
            (-0.555, side * 0.1030, 0.0525, 0.0610),
            (-0.620, side * 0.1035, 0.0480, 0.0560),
            (-0.700, side * 0.1045, 0.0400, 0.0460),
            (-0.770, side * 0.1050, 0.0320, 0.0360),
            (-0.820, side * 0.1050, 0.0300, 0.0340),
        ]
        krings = [_ring(y, rx, rz, rz, 0.0, w_leg_y(y, side), cx=cx) for y, cx, rx, rz in legskin]
        loft_fb(m, krings, 12, 'skin', superellipse=0.95,
                uv_fn=lambda u, v, j, i: _skin(0.25 + 0.45 * u, 0.10 + 0.55 * v))

        wl = lambda y, x, z, u, v, s=side: w_leg_y(y, s)
        # 4. practical courier boots: padded collar, shaft, laced upper, rubber sole
        cuff = [
            (-0.752, side * 0.1050, -0.002, 0.0385, 0.0430),
            (-0.758, side * 0.1050, -0.002, 0.0420, 0.0470),
            (-0.778, side * 0.1050, -0.002, 0.0420, 0.0470),
            (-0.784, side * 0.1050, -0.002, 0.0390, 0.0440),
        ]
        loft_fb(m, [_ring(y, rx, rz, rz, cz, w_leg_y(y, side), cx=cx) for y, cx, cz, rx, rz in cuff],
                14, 'rib', superellipse=0.95, uv_fn=lambda u, v, j, i: uv('rib', u, 0.1 + 0.8 * v))
        shaft = [
            (-0.780, side * 0.1050, -0.003, 0.0400, 0.0455),
            (-0.808, side * 0.1050, -0.004, 0.0415, 0.0485),
            (-0.840, side * 0.1050, -0.005, 0.0425, 0.0510),
            (-0.862, side * 0.1050, -0.004, 0.0430, 0.0520),
        ]
        loft_fb(m, [_ring(y, rx, rz, rz, cz, w_leg_y(y, side), cx=cx) for y, cx, cz, rx, rz in shaft],
                14, 'shoe', superellipse=0.95, uv_fn=lambda u, v, j, i: uv('shoe', u, 0.08 + 0.5 * v))
        # foot upper: rounded heel -> instep -> toe
        foot = [
            (-0.092, side * 0.105, -0.8930, 0.0270, 0.0380),
            (-0.064, side * 0.105, -0.8890, 0.0375, 0.0470),
            (-0.010, side * 0.105, -0.8870, 0.0400, 0.0490),
            (0.044, side * 0.105, -0.8930, 0.0420, 0.0430),
            (0.094, side * 0.105, -0.9000, 0.0430, 0.0350),
            (0.134, side * 0.105, -0.9080, 0.0360, 0.0260),
            (0.158, side * 0.105, -0.9140, 0.0200, 0.0150),
        ]
        loft_z(m, foot, 'shoe', w_leg_y(-0.90, side), seg=14, superellipse=0.86,
               u0=0.05, u1=0.95, v0=0.55, v1=0.98)
        # toe cap (pale rubber bumper)
        ellipsoid_custom(m, (side * 0.105, -0.9150, 0.1330), (0.0365, 0.0230, 0.0300), 'sole', w_leg_y(-0.915, side),
                         lat_seg=5, lon_seg=12, uv_fn=lambda u, v: uv('sole', 0.1 + 0.8 * u, 0.15 + 0.4 * v))
        # tread sole
        sole = [
            (-0.098, side * 0.105, -0.9485, 0.0290, 0.0115),
            (-0.040, side * 0.105, -0.9480, 0.0390, 0.0125),
            (0.020, side * 0.105, -0.9480, 0.0435, 0.0125),
            (0.094, side * 0.105, -0.9480, 0.0455, 0.0120),
            (0.140, side * 0.105, -0.9480, 0.0380, 0.0115),
            (0.166, side * 0.105, -0.9485, 0.0240, 0.0105),
        ]
        loft_z(m, sole, 'sole', w_leg_y(-0.95, side), seg=14, superellipse=0.58,
               u0=0.05, u1=0.95, v0=0.62, v1=0.95)
        # heel counter strap and ankle strap with amber buckle
        box(m, (side * 0.105, -0.812, 0.0220), (0.0760, 0.0150, 0.0360), 'leather', w_leg_y(-0.812, side))
        box(m, (side * 0.1430, -0.812, 0.0300), (0.0100, 0.0200, 0.0160), 'frame', w_leg_y(-0.812, side))
        # tongue + laces across the instep
        box(m, (side * 0.105, -0.8760, 0.0450), (0.0330, 0.0430, 0.0130), 'tank', w_leg_y(-0.876, side), rot_y=0.0)
        for ly, lz, lw in ((-0.8525, 0.0300, 0.0830), (-0.8620, 0.0470, 0.0860), (-0.8730, 0.0640, 0.0820)):
            tube(m, [(side * 0.105 - lw / 2, ly, lz), (side * 0.105, ly + 0.003, lz + 0.004), (side * 0.105 + lw / 2, ly, lz)],
                 0.0032, 'rib', w_leg_y(ly, side), seg=5, cap=True, outward=(0, 1, 0.4),
                 uv_fn=lambda t, a: uv('rib', 0.1 + 0.8 * t, 0.3 + 0.2 * ((a + 1) % 1)))
        # heel pull tab
        box(m, (side * 0.105, -0.822, -0.0500), (0.0160, 0.0400, 0.0090), 'rib', w_leg_y(-0.822, side))

    # 5. thigh rig on her left thigh: fitted double strap, pouch, amber buckle
    rig = [
        _ring(-0.292, 0.0652, 0.0712, 0.0712, 0.002, w_leg_y(-0.292, 1), cx=0.0967),
        _ring(-0.296, 0.0672, 0.0732, 0.0732, 0.002, w_leg_y(-0.296, 1), cx=0.0968),
        _ring(-0.328, 0.0672, 0.0732, 0.0732, 0.002, w_leg_y(-0.328, 1), cx=0.0975),
        _ring(-0.332, 0.0652, 0.0712, 0.0712, 0.002, w_leg_y(-0.332, 1), cx=0.0976),
    ]
    loft_fb(m, rig, 18, 'leather', superellipse=0.94, uv_fn=lambda u, v, j, i: uv('leather', u, 0.1 + 0.8 * v))
    wrig = w_leg_y(-0.312, 1)
    box(m, (0.1650, -0.3120, 0.0060), (0.0240, 0.0620, 0.0540), 'leather', wrig)
    box(m, (0.1780, -0.3080, 0.0060), (0.0080, 0.0440, 0.0560), 'rib', wrig)
    box(m, (0.1700, -0.2860, 0.0340), (0.0120, 0.0180, 0.0120), 'frame', w_leg_y(-0.286, 1))
    box(m, (0.1660, -0.3360, 0.0060), (0.0220, 0.0100, 0.0500), 'tank', w_leg_y(-0.336, 1))


# ===================================================================== builder
def build_viper_vale_p2(m, cfg):
    """Custom-only Phase 02 Viper Vale. Returns an empty keep set (no base shells)."""
    add_viper_head_p2(m, cfg)
    add_viper_hair_p2(m, cfg)
    add_viper_torso_p2(m, cfg)
    add_viper_arms_p2(m, cfg)
    add_viper_lower_p2(m, cfg)
    add_viper_pack_p2(m, cfg)
    return set()


# ===================================================================== atlas paint
def _vnoise(h, w, seed, scale):
    rng = np.random.default_rng(seed)
    gh, gw = max(2, int(h / scale) + 2), max(2, int(w / scale) + 2)
    g = rng.random((gh, gw)).astype(np.float32)
    im = Image.fromarray((g * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
    return np.asarray(im, dtype=np.float32) / 255.0


def _cloth(w, h, base, seed, twill=0.0, strength=0.05, rib=0.0, sweep=0.0, tread=0.0):
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    n = _vnoise(h, w, seed, 6.0)
    fine = _vnoise(h, w, seed + 1, 1.6)
    v = np.zeros((h, w), np.float32)
    if twill:
        v += strength * np.sin((xx + yy) * (2 * np.pi / twill))
    if rib:
        v += rib * np.sin(xx * (2 * np.pi / 4.0))
    if tread:
        v += tread * np.sin(yy * (2 * np.pi / 8.0))
    v += (n - 0.5) * 0.10 + (fine - 0.5) * 0.06
    if sweep:
        v += sweep * np.sin((yy / max(1, h)) * np.pi + (n - 0.5) * 0.6)
    col = np.array(base, np.float32)[None, None, :] * (1.0 + v[..., None])
    return np.clip(col, 0, 255)


def _paint_face_decal(size=512, ss=3):
    """Planar front-projected face decal for Viper's sculpted head."""
    Wp = size * ss
    S = Wp / FACE_SPAN

    def P(x, y):
        return (Wp / 2 + x * S, (FACE_TOP - y) * S)

    def R(m):
        return m * S

    yy, xx = np.mgrid[0:Wp, 0:Wp].astype(np.float32)
    x = (xx - Wp / 2) / S
    y = FACE_TOP - yy / S
    dx = (x + 0.010) / 0.105
    dy = (y - 0.706) / 0.135
    rr = np.sqrt(dx * dx + dy * dy)
    light = 1.030 - 0.19 * np.clip(rr, 0, 1.5) ** 1.6
    side = np.clip((np.abs(x) - 0.055) / 0.06, 0, 1)
    light -= 0.17 * side ** 1.3
    light += 0.035 * np.clip((y - 0.725) / 0.08, -1, 1)
    noise = _vnoise(Wp, Wp, 71, Wp / 24.0) * 0.03 + _vnoise(Wp, Wp, 72, Wp / 90.0) * 0.025 - 0.027
    skin = np.array(SKIN_RGB, np.float32)
    base = np.clip(skin[None, None, :] * light[..., None] * (1.0 + noise[..., None]), 0, 255).astype(np.uint8)
    img = Image.fromarray(base, 'RGB').convert('RGBA')

    def overlay(draw_fn, blur=0.0):
        nonlocal img
        ov = Image.new('RGBA', (Wp, Wp), (0, 0, 0, 0))
        d = ImageDraw.Draw(ov)
        draw_fn(d)
        if blur > 0:
            ov = ov.filter(ImageFilter.GaussianBlur(R(blur)))
        img = Image.alpha_composite(img, ov)

    def ell(d, cx, cy, rx, ry, col, alpha):
        px, py = P(cx, cy)
        d.ellipse((px - R(rx), py - R(ry), px + R(rx), py + R(ry)), fill=col + (alpha,))

    def poly(d, pts, col, alpha):
        d.polygon([P(a, b) for a, b in pts], fill=col + (alpha,))

    def line(d, pts, col, alpha, w):
        d.line([P(a, b) for a, b in pts], fill=col + (alpha,), width=max(1, int(round(R(w)))), joint='curve')

    # ---- broad painted values: contour, cheekbone light, chin, temples
    def shade(d):
        for s in (-1, 1):
            ell(d, s * 0.0525, 0.6620, 0.0225, 0.0120, (158, 96, 74), 62)     # cheek hollow
            ell(d, s * 0.0605, 0.6260, 0.0165, 0.0180, (138, 82, 62), 54)     # jaw edge
            ell(d, s * 0.0660, 0.7380, 0.0130, 0.0200, (170, 110, 84), 42)    # temple
            ell(d, s * 0.0410, 0.6845, 0.0200, 0.0092, (246, 192, 148), 80)   # cheekbone
        ell(d, 0.0000, 0.7660, 0.0420, 0.0200, (238, 180, 138), 62)           # forehead
        ell(d, 0.0000, 0.6120, 0.0120, 0.0070, (236, 174, 132), 58)           # chin
        ell(d, 0.0000, 0.5800, 0.0400, 0.0100, (142, 86, 66), 62)             # under jaw
        line(d, [(0.0005, 0.7160), (0.0000, 0.7000), (0.0000, 0.6860)], (246, 194, 152), 105, 0.0038)
    overlay(shade, 0.0060)

    # ---- sockets, smoky shadow, brow bone light
    def sockets(d):
        for s in (-1, 1):
            ell(d, s * 0.0315, 0.7035, 0.0192, 0.0100, (144, 86, 70), 72)
            ell(d, s * 0.0328, 0.7088, 0.0164, 0.0054, (98, 52, 58), 140)
            ell(d, s * 0.0486, 0.7094, 0.0068, 0.0040, (92, 48, 56), 118)
            ell(d, s * 0.0185, 0.7032, 0.0032, 0.0026, (240, 204, 174), 100)
            ell(d, s * 0.0315, 0.6970, 0.0140, 0.0024, (156, 96, 80), 58)
            ell(d, s * 0.0310, 0.7240, 0.0170, 0.0030, (240, 186, 146), 60)
    overlay(sockets, 0.0024)

    # ---- eyes: almond opening, hooded upper lid, green iris looking sideways
    a_eye, b_up, b_lo, tilt = 0.0150, 0.0049, 0.0046, 0.0009
    for sgn in (-1, 1):
        ex, ey = sgn * 0.0315, 0.7035

        def upper(dxx):
            u = dxx / a_eye
            return ey + b_up * (max(0.0, 1 - u * u) ** 0.78) + tilt * u * sgn

        def lower(dxx):
            u = dxx / a_eye
            return ey - b_lo * (max(0.0, 1 - u * u)) + tilt * u * sgn * 0.7

        xs = np.linspace(-a_eye, a_eye, 29)
        opening = [(ex + dxx, upper(dxx)) for dxx in xs] + [(ex + dxx, lower(dxx)) for dxx in xs[::-1]]
        layer = Image.new('RGBA', (Wp, Wp), (0, 0, 0, 0))
        ld = ImageDraw.Draw(layer)
        ld.polygon([P(px_, py_) for px_, py_ in opening], fill=(238, 230, 222, 255))
        # sclera corner shading
        ell(ld, ex - sgn * a_eye * 0.82, ey + 0.0005, 0.0042, 0.0040, (196, 170, 158), 150)
        ell(ld, ex + sgn * a_eye * 0.86, ey + 0.0008, 0.0036, 0.0036, (188, 160, 150), 140)
        ell(ld, ex, ey + 0.0036, a_eye * 0.92, 0.0026, (176, 150, 142), 120)
        # iris glancing to her left (viewer's right)
        gx, gy = ex + 0.0021, ey + 0.0005
        ell(ld, gx, gy, 0.0067, 0.0067, (18, 52, 38), 255)
        ell(ld, gx, gy, 0.0060, 0.0060, (40, 124, 88), 255)
        ell(ld, gx, gy, 0.0051, 0.0051, (84, 192, 124), 255)
        ell(ld, gx, gy - 0.0017, 0.0040, 0.0028, (140, 222, 166), 220)
        ell(ld, gx, gy + 0.0031, 0.0058, 0.0028, (28, 86, 62), 150)
        ell(ld, gx, gy, 0.0027, 0.0027, (10, 14, 12), 255)
        ell(ld, gx - 0.0023, gy + 0.0024, 0.0013, 0.0013, (255, 250, 240), 255)
        ell(ld, gx + 0.0019, gy - 0.0016, 0.0006, 0.0006, (255, 250, 240), 215)
        mask = Image.new('L', (Wp, Wp), 0)
        ImageDraw.Draw(mask).polygon([P(px_, py_) for px_, py_ in opening], fill=255)
        layer.putalpha(Image.composite(layer.getchannel('A'), Image.new('L', (Wp, Wp), 0), mask))
        img = Image.alpha_composite(img, layer)

        def eye_detail(d):
            # upper lash line, thicker toward the wing
            pts_in = [(ex + sgn * dxx, upper(dxx) + 0.0002) for dxx in np.linspace(-a_eye * 0.96, 0.0, 9)]
            pts_out = [(ex + sgn * dxx, upper(dxx) + 0.0002) for dxx in np.linspace(0.0, a_eye * 0.97, 11)]
            line(d, pts_in, (24, 16, 18), 255, 0.0017)
            line(d, pts_out, (24, 16, 18), 255, 0.0024)
            wx0, wy0 = ex + sgn * a_eye * 0.95, upper(a_eye * 0.95) + 0.0002
            line(d, [(wx0, wy0), (ex + sgn * (a_eye + 0.0028), ey + 0.0048)], (24, 16, 18), 245, 0.0018)
            line(d, [(ex + sgn * (a_eye + 0.0026), ey + 0.0047), (ex + sgn * (a_eye + 0.0058), ey + 0.0066)],
                 (24, 16, 18), 235, 0.0009)
            # individual lashes on the outer third
            for dxx, ly, lx in ((0.0062, 0.0030, 0.0030), (0.0098, 0.0038, 0.0034), (0.0124, 0.0044, 0.0036)):
                ox, oy = ex + sgn * dxx, upper(dxx) + 0.0005
                line(d, [(ox, oy), (ex + sgn * (dxx + lx), oy + ly)], (22, 14, 16), 225, 0.0008)
            # hooded crease sitting right above the lash line
            crease = [(ex + sgn * dxx, upper(dxx) + 0.0018) for dxx in np.linspace(-a_eye * 0.86, a_eye * 0.92, 12)]
            line(d, crease, (118, 68, 58), 150, 0.0010)
            # soft lower lash line from the outer corner inward
            low = [(ex + sgn * dxx, lower(dxx) - 0.0003) for dxx in np.linspace(a_eye * 0.98, a_eye * 0.12, 10)]
            line(d, low, (62, 36, 34), 170, 0.0008)
            # inner corner sparkle
            ell(d, ex - sgn * a_eye * 0.90, ey - 0.0002, 0.0014, 0.0012, (250, 226, 204), 160)
        overlay(eye_detail, 0.0)

    # ---- expressive asymmetric brows (her left lower and bolder)
    def brows(d):
        top_l = [(-0.0115, 0.7198), (-0.0260, 0.7244), (-0.0380, 0.7282), (-0.0470, 0.7264), (-0.0550, 0.7226)]
        bot_l = [(-0.0542, 0.7216), (-0.0462, 0.7234), (-0.0362, 0.7234), (-0.0252, 0.7212), (-0.0116, 0.7170)]
        poly(d, top_l + bot_l, (28, 18, 16), 224)
        top_r = [(0.0112, 0.7174), (0.0246, 0.7214), (0.0360, 0.7252), (0.0460, 0.7240), (0.0542, 0.7208)]
        bot_r = [(0.0534, 0.7198), (0.0455, 0.7214), (0.0346, 0.7210), (0.0236, 0.7182), (0.0114, 0.7148)]
        poly(d, top_r + bot_r, (26, 16, 14), 228)
        # hair strokes
        for (x0, y0, x1, y1) in ((-0.030, 0.7208, -0.041, 0.7252), (-0.024, 0.7196, -0.036, 0.7238),
                                 (-0.046, 0.7232, -0.052, 0.7216)):
            line(d, [(x0, y0), (x1, y1)], (66, 44, 34), 110, 0.0007)
        for (x0, y0, x1, y1) in ((0.027, 0.7182, 0.038, 0.7222), (0.033, 0.7186, 0.044, 0.7218),
                                 (0.044, 0.7210, 0.051, 0.7198)):
            line(d, [(x0, y0), (x1, y1)], (66, 44, 34), 110, 0.0007)
    overlay(brows, 0.0012)

    # ---- nose
    def nose(d):
        for s in (-1, 1):
            line(d, [(s * 0.0048, 0.7160), (s * 0.0078, 0.6960), (s * 0.0105, 0.6790), (s * 0.0122, 0.6735)],
                 (152, 92, 70), 85, 0.0032)
            ell(d, s * 0.0128, 0.6745, 0.0022, 0.0030, (140, 82, 62), 70)
        ell(d, 0.0004, 0.6705, 0.0120, 0.0032, (142, 84, 64), 100)
        ell(d, 0.0000, 0.6600, 0.0060, 0.0020, (158, 98, 76), 48)
        ell(d, 0.0000, 0.6770, 0.0034, 0.0024, (248, 198, 156), 115)
    overlay(nose, 0.0011)

    def nostrils(d):
        for s in (-1, 1):
            ell(d, s * 0.0078, 0.6722, 0.0030, 0.0017, (84, 44, 38), 220)
    overlay(nostrils, 0.0004)

    # ---- lips: rose lipstick, fuller lower lip, asymmetric smile tilted to her left
    def lip_shadow(d):
        ell(d, 0.0004, 0.6412, 0.0110, 0.0022, (140, 84, 64), 108)
        ell(d, 0.0000, 0.6595, 0.0130, 0.0018, (160, 100, 78), 50)
    overlay(lip_shadow, 0.0013)

    def lips(d):
        upper = [(-0.0212, 0.6530), (-0.0143, 0.6556), (-0.0072, 0.6570), (-0.0032, 0.6568), (0.0000, 0.6552),
                 (0.0032, 0.6568), (0.0072, 0.6570), (0.0143, 0.6558), (0.0216, 0.6550), (0.0216, 0.6542),
                 (0.0106, 0.6524), (0.0000, 0.6516), (-0.0106, 0.6518)]
        poly(d, upper, (154, 58, 70), 238)
        lower = [(-0.0208, 0.6529), (-0.0100, 0.6519), (0.0000, 0.6515), (0.0100, 0.6522), (0.0212, 0.6542),
                 (0.0178, 0.6484), (0.0095, 0.6454), (0.0000, 0.6446), (-0.0095, 0.6453), (-0.0172, 0.6482)]
        poly(d, lower, (184, 78, 90), 236)
    overlay(lips, 0.0005)

    def lip_detail(d):
        line(d, [(-0.0226, 0.6536), (-0.0212, 0.6530), (-0.0106, 0.6519), (0.0000, 0.6515), (0.0106, 0.6522),
                 (0.0212, 0.6542), (0.0238, 0.6560)], (56, 20, 26), 240, 0.0012)
        ell(d, 0.0000, 0.6474, 0.0098, 0.0020, (234, 144, 142), 135)
        ell(d, -0.0008, 0.6478, 0.0050, 0.0010, (248, 182, 172), 95)
        ell(d, 0.0000, 0.6546, 0.0058, 0.0008, (212, 112, 118), 90)
        ell(d, 0.0232, 0.6560, 0.0014, 0.0012, (96, 52, 44), 145)
        ell(d, -0.0220, 0.6536, 0.0012, 0.0011, (96, 52, 44), 110)
    overlay(lip_detail, 0.0004)

    def mark(d):
        ell(d, 0.0418, 0.6852, 0.0009, 0.0009, (86, 54, 42), 190)
    overlay(mark, 0.0002)

    return img.convert('RGB').resize((size, size), Image.LANCZOS)


def paint_viper_atlas(base, normal, defn=None):
    """Repaint Viper's atlas: clean fabrics, tailored teal/denim/leather, amber
    pull sub-rect, rose lip sub-rect and the planar face decal."""
    arr = np.array(base).copy()

    def put(rect, tex):
        x0, y0, x1, y1 = rect
        tw, th = x1 - x0, y1 - y0
        if tex.shape[1] != tw or tex.shape[0] != th:
            tex = np.asarray(Image.fromarray(np.clip(tex, 0, 255).astype(np.uint8)).resize((tw, th), Image.LANCZOS))
        arr[y0:y1, x0:x1] = np.clip(tex, 0, 255).astype(np.uint8)

    put(REGIONS['hoodie'], _cloth(256, 256, (30, 148, 142), 301, twill=8.0, strength=0.045, sweep=0.028))
    put(REGIONS['tank'], _cloth(256, 256, (21, 98, 98), 302, twill=0.0, rib=0.045, sweep=0.02))
    put(REGIONS['rib'], _cloth(256, 64, (64, 194, 186), 303, twill=0.0, rib=0.06))
    put(REGIONS['denim'], _cloth(256, 256, (37, 50, 64), 304, twill=6.5, strength=0.05, sweep=0.03))
    put(REGIONS['leather'], _cloth(256, 192, (78, 52, 36), 305, twill=0.0, sweep=0.10))
    put(REGIONS['shoe'], _cloth(256, 128, (48, 46, 48), 306, twill=0.0, sweep=0.12))
    put(REGIONS['sole'], _cloth(256, 64, (206, 196, 176), 307, twill=0.0, tread=0.045))
    # skin: warm tan with a gentle gradient
    yy, xx = np.mgrid[0:256, 0:192].astype(np.float32)
    sn = _vnoise(256, 192, 309, 10.0) * 0.03 + _vnoise(256, 192, 310, 2.0) * 0.02 - 0.025
    light = 1.060 - 0.07 * (yy / 256.0) + 0.03 * np.cos((xx / 192.0 - 0.5) * np.pi)
    skin = np.array(SKIN_RGB, np.float32)[None, None, :] * light[..., None] * (1.0 + sn[..., None])
    put(REGIONS['skin'], skin)
    # metal (steel brushed) with the amber pull/buckle sub-rect on its right half
    metal = _cloth(256, 64, (146, 150, 156), 308, twill=0.0, sweep=0.05)
    yy2, xx2 = np.mgrid[0:64, 0:256].astype(np.float32)
    metal = metal * (1.0 + 0.035 * np.sin(yy2 * (2 * np.pi / 3.0)))[..., None]
    fx0 = 896 - REGIONS['metal'][0]
    ax = (xx2[:, fx0:] - fx0) / float(256 - fx0)
    ay = yy2[:, fx0:] / 64.0
    amber = np.array((230, 140, 42), np.float32)[None, None, :] * (1.06 - 0.14 * ay + 0.10 * np.sin(ax * np.pi))[..., None]
    amber = amber * (1.0 + (_vnoise(64, 256 - fx0, 311, 4.0) - 0.5) * 0.08)[..., None]
    metal[:, fx0:] = amber
    put(REGIONS['metal'], metal)
    # eye sub-rect reused as the rose lip volume paint
    ly = np.linspace(0, 1, 64, dtype=np.float32)[:, None, None]
    lx = np.linspace(0, 1, 64, dtype=np.float32)[None, :, None]
    lip_top = np.array((152, 56, 68), np.float32)
    lip_mid = np.array((198, 90, 102), np.float32)
    lip_bot = np.array((166, 64, 78), np.float32)
    t = np.abs(ly - 0.42) / 0.58
    lip = np.where(ly[..., 0] < 0.42, lip_top + (lip_mid - lip_top) * np.clip((ly - 0.10) / 0.32, 0, 1),
                   lip_mid + (lip_bot - lip_mid) * np.clip((ly - 0.42) / 0.50, 0, 1))
    lip = lip * (1.0 - 0.16 * (np.abs(lx - 0.5) * 2) ** 2)
    put(REGIONS['eyes'], np.broadcast_to(lip, (64, 64, 3)).copy())
    # planar face decal
    face = np.asarray(_paint_face_decal(512, 3)).astype(np.float32)
    put(FACE_RECT, face)
    # gutters on the left edge of the right-hand regions
    for name in ('hoodie', 'denim', 'leather', 'shoe', 'sole', 'rib', 'metal', 'tank', 'skin'):
        rx0, ry0, rx1, ry1 = REGIONS[name]
        if rx0 >= 4:
            arr[ry0:ry1, rx0 - 4:rx0] = arr[ry0:ry1, rx0:rx0 + 4]
    # neutral normal inside the face decal
    narr = np.array(normal).copy()
    narr[0:512, 0:512] = (128, 128, 255)
    return Image.fromarray(arr), Image.fromarray(narr)
