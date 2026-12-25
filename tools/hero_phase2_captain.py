"""Phase 2 art-standard builder for Captain Catastrophe."""
import numpy as np

from hero_mesh import (
    PELVIS, TORSO, HEAD, ARM_UL, ARM_LL, ARM_UR, ARM_LR,
    THIGH_L, SHIN_L, THIGH_R, SHIN_R, blend,
)
from hero_v2_base import (
    load_quaternius, add_retargeted, region_scale_deform, head_only_deform, eye_deform,
)
from hero_v2_atlas import uv_eye, uv_brow
from hero_v2_parts import smooth, clamp
from hero_phase2_atlas import P2_DEFS, uvp
from hero_phase2_common import (
    uv_skin, loft2, ellipsoid2, tube2, ribbon2, panel2, box2, disc2, oval_ring, loft_z2,
    w_arm_all, w_torso_shoulders, w_skirt, arm_cx,
    add_neck_human, add_ear, add_bare_arm, add_hand, add_cuff, add_boot, add_hair_cap,
)


def _mix(w1, w2, t):
    d = {}
    for b, v in w1:
        d[b] = d.get(b, 0.0) + v * (1.0 - t)
    for b, v in w2:
        d[b] = d.get(b, 0.0) + v * t
    return [(b, v) for b, v in d.items() if v > 1e-6]


def _coat_w(y, x=0.0, z=0.0):
    m = smooth(-0.04, 0.11, y)
    return _mix(w_skirt(y), w_torso_shoulders(y, x, z), m)


def _interp(y, table):
    if y <= table[0][0]:
        return table[0][1]
    if y >= table[-1][0]:
        return table[-1][1]
    for i in range(len(table) - 1):
        if table[i][0] <= y <= table[i + 1][0]:
            t = (y - table[i][0]) / (table[i + 1][0] - table[i][0])
            return table[i][1] + (table[i + 1][1] - table[i][1]) * t
    return table[-1][1]


COAT_PROFILE = [
    (-0.320, 0.226, 0.154), (-0.250, 0.224, 0.153), (-0.180, 0.216, 0.148),
    (-0.110, 0.204, 0.142), (-0.040, 0.192, 0.134), (0.030, 0.186, 0.128),
    (0.100, 0.187, 0.129), (0.180, 0.193, 0.131), (0.260, 0.205, 0.136),
    (0.330, 0.214, 0.139), (0.395, 0.214, 0.136), (0.445, 0.196, 0.127),
    (0.480, 0.148, 0.109), (0.506, 0.088, 0.080),
]
COAT_GAP = 0.43


def _coat_vals(y):
    return (_interp(y, [(p[0], p[1]) for p in COAT_PROFILE]),
            _interp(y, [(p[0], p[2]) for p in COAT_PROFILE]))


def add_coat(m):
    outer = []
    for y, rx, rz in COAT_PROFILE:
        outer.append({'y': y, 'rx': rx, 'rz': rz, 'w': _coat_w(y), 'a0': COAT_GAP, 'a1': 2 * np.pi - COAT_GAP})
    loft2(m, outer, 26, 'hoodie', weights=None, arc='ring', superellipse=0.88,
          uv_fn=lambda u, v, r, i: uvp('hoodie', u, 0.04 + 0.92 * v))
    inner = []
    for y, rx, rz in COAT_PROFILE:
        inner.append({'y': y, 'rx': rx - 0.011, 'rz': rz - 0.011, 'w': _coat_w(y),
                      'a0': COAT_GAP + 0.03, 'a1': 2 * np.pi - COAT_GAP - 0.03})
    loft2(m, inner, 26, 'rib', weights=None, arc='ring', superellipse=0.88,
          uv_fn=lambda u, v, r, i: uvp('rib', u, 0.10 + 0.60 * v))

    # lower coat skirt: a separate, slightly flared layer with its own hem and lining
    skirt_out = []
    skirt_in = []
    n = 6
    for j in range(n + 1):
        t = j / n
        y = -0.075 + (-0.355 + 0.075) * t
        rx = 0.196 + (0.236 - 0.196) * t
        rz = 0.138 + (0.162 - 0.138) * t
        w = _coat_w(y)
        skirt_out.append({'y': y, 'rx': rx, 'rz': rz, 'w': w, 'a0': 0.39, 'a1': 2 * np.pi - 0.39,
                          'p': (y, rx, rz, 0.39)})
        skirt_in.append({'y': y, 'rx': rx - 0.010, 'rz': rz - 0.010, 'w': w,
                         'a0': 0.42, 'a1': 2 * np.pi - 0.42})
    loft2(m, skirt_out, 26, 'hoodie', weights=None, arc='ring', superellipse=0.9,
          uv_fn=lambda u, v, r, i: uvp('hoodie', u, 0.10 + 0.85 * v))
    loft2(m, skirt_in, 26, 'leather2', weights=None, arc='ring', superellipse=0.9,
          uv_fn=lambda u, v, r, i: uvp('leather2', u, 0.10 + 0.55 * v))
    # front openings + bottom hem piping (gold braid)
    for side in (1, -1):
        pts = []
        for j in range(9):
            t = j / 8
            y = -0.075 + (-0.355 + 0.075) * t
            rx = 0.196 + (0.236 - 0.196) * t
            rz = 0.138 + (0.162 - 0.138) * t
            a = 0.39 if side > 0 else 2 * np.pi - 0.39
            pts.append(((rx + 0.004) * np.sin(a), y, (rz + 0.004) * np.cos(a)))
        tube2(m, pts, 0.0046, 'metal', _coat_w(-0.2), seg=5, cap=True, outward=(0, 0, 1))

    # front edges of the upper coat: gold piping from collar to hem
    for side in (1, -1):
        pts = []
        for y in (0.500, 0.470, 0.430, 0.380, 0.320, 0.250, 0.180, 0.100, 0.020, -0.060, -0.150, -0.240, -0.318):
            rx, rz = _coat_vals(y)
            a = COAT_GAP if side > 0 else 2 * np.pi - COAT_GAP
            pts.append(((rx + 0.004) * np.sin(a), y, (rz + 0.004) * np.cos(a)))
        tube2(m, pts, 0.0048, 'metal', _coat_w(0.2), seg=5, cap=True, outward=(0, 0, 1))

    # gold buttons in two columns on the chest
    for side in (1, -1):
        for y in (0.372, 0.292, 0.212, 0.132, 0.052):
            rx, rz = _coat_vals(y)
            x = side * 0.048
            z = rz * np.sqrt(max(0.05, 1.0 - (x / rx) ** 2)) + 0.006
            w = _coat_w(y)
            disc2(m, (x, y, z), 0.0125, 'metal', w, seg=14, axis='z')
            ellipse_rim(m, (x, y, z + 0.001), 0.0125, 0.0024, 'gold', w)
            ellipsoid2(m, (x, y, z + 0.003), (0.0036, 0.0036, 0.0024), 'steel', w, lat_seg=4, lon_seg=6)

    # collar: high standing naval collar, open at the front, with lining
    col = [
        {'y': 0.470, 'rx': 0.146, 'rz': 0.116, 'cz': -0.008, 'w': [(TORSO, 1.0)], 'a0': 0.95, 'a1': 5.33},
        {'y': 0.505, 'rx': 0.132, 'rz': 0.108, 'cz': -0.008, 'w': [(TORSO, 1.0)], 'a0': 0.98, 'a1': 5.30},
        {'y': 0.542, 'rx': 0.124, 'rz': 0.102, 'cz': -0.006, 'w': [(TORSO, 0.8), (HEAD, 0.2)], 'a0': 1.06, 'a1': 5.22},
    ]
    loft2(m, col, 18, 'hoodie', weights=None, arc='ring', superellipse=0.9,
          uv_fn=lambda u, v, r, i: uvp('hoodie', u, 0.12 + 0.35 * v))
    col_in = [
        {'y': 0.474, 'rx': 0.135, 'rz': 0.105, 'cz': -0.008, 'w': [(TORSO, 1.0)], 'a0': 1.02, 'a1': 5.26},
        {'y': 0.532, 'rx': 0.116, 'rz': 0.094, 'cz': -0.006, 'w': [(TORSO, 0.85), (HEAD, 0.15)], 'a0': 1.12, 'a1': 5.16},
    ]
    loft2(m, col_in, 18, 'rib', weights=None, arc='ring', superellipse=0.9,
          uv_fn=lambda u, v, r, i: uvp('rib', u, 0.20 + 0.4 * v))
    top = []
    for i in range(13):
        a = 1.06 + (5.22 - 1.06) * i / 12
        top.append((0.124 * np.sin(a), 0.544, -0.006 + 0.102 * np.cos(a)))
    tube2(m, top, 0.0052, 'metal', [(TORSO, 0.85), (HEAD, 0.15)], seg=6, cap=True, outward=(0, 1, 0))

    # broad folded lapels with braid trim
    for side in (1, -1):
        ys = [0.472, 0.400, 0.322, 0.242, 0.158]
        edge, outer_e = [], []
        for y in ys:
            rx, rz = _coat_vals(y)
            a = COAT_GAP if side > 0 else 2 * np.pi - COAT_GAP
            x, z = rx * np.sin(a), rz * np.cos(a)
            edge.append((x, y, z + 0.008))
            out_x = side * (0.062 + 0.014 * (0.472 - y))
            outer_e.append((x + out_x, y - 0.010, z + 0.016))
        for i in range(len(ys) - 1):
            c = [edge[i], outer_e[i], outer_e[i + 1], edge[i + 1]]
            if side < 0:
                c = [c[1], c[0], c[3], c[2]]
            panel2(m, c, 'hoodie', _coat_w(ys[i]), uv_rect=(0.10, 0.10, 0.90, 0.80), double=True)
        tube2(m, outer_e, 0.0044, 'metal', _coat_w(0.3), seg=5, cap=True, outward=(0, 0, 1))
        for y in (0.385, 0.255):
            rx, rz = _coat_vals(y)
            a = COAT_GAP if side > 0 else 2 * np.pi - COAT_GAP
            x = rx * np.sin(a) + side * 0.030
            z = rz * np.cos(a) + 0.022
            ellipsoid2(m, (x, y, z), (0.0090, 0.0090, 0.0062), 'metal', _coat_w(y), lat_seg=5, lon_seg=8)

    # gold fringed epaulettes riding the shoulders
    for side in (1, -1):
        w = [(TORSO, 1.0)]
        ellipsoid2(m, (side * 0.170, 0.470, -0.004), (0.064, 0.013, 0.043), 'metal', w,
                   lat_seg=6, lon_seg=14, uv_rect=(0.05, 0.15, 0.95, 0.85))
        oval_ring(m, (side * 0.170, 0.474, -0.004), 0.060, 0.040, 0.0042, 'gold', w, seg=20, tube_seg=5, axis='y')
        ellipsoid2(m, (side * 0.122, 0.474, -0.004), (0.012, 0.008, 0.012), 'gold', w, lat_seg=4, lon_seg=8)
        for i in range(5):
            z = -0.038 + i * 0.018
            pts = [(side * 0.226, 0.462, z), (side * 0.234, 0.452, z * 1.02), (side * 0.236, 0.432, z * 1.04)]
            tube2(m, pts, [0.0058, 0.0052, 0.0038], 'gold', w, seg=6, cap=True, outward=(side, 0, 0))

    # white cravat + gold pin at the throat (replaces the old sash knot)
    w_t = [(TORSO, 1.0)]
    for i, (y0, y1, w0, w1, z0, z1) in enumerate((
            (0.486, 0.420, 0.018, 0.058, 0.096, 0.139),
            (0.478, 0.392, 0.014, 0.048, 0.100, 0.136),
            (0.470, 0.358, 0.010, 0.030, 0.104, 0.130))):
        corners = [(-w0, y0, z0), (w0, y0, z0), (w1, y1, z1), (-w1, y1, z1)]
        panel2(m, corners, 'tank', w_t, uv_rect=(0.10, 0.08 + 0.12 * i, 0.90, 0.90), double=True)
        tube2(m, [(0.0, y0, z0 + 0.004), (w1 * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5 + 0.008), (w1 * 0.85, y1, z1 + 0.004)],
              0.0040, 'tank', w_t, seg=5, cap=True, outward=(0, 0, 1))
        tube2(m, [(0.0, y0, z0 + 0.004), (-w1 * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5 + 0.008), (-w1 * 0.85, y1, z1 + 0.004)],
              0.0040, 'tank', w_t, seg=5, cap=True, outward=(0, 0, 1))
    ellipsoid2(m, (0.0, 0.438, 0.133), (0.014, 0.016, 0.008), 'metal', w_t, lat_seg=5, lon_seg=10)
    ellipsoid2(m, (0.0, 0.438, 0.140), (0.006, 0.007, 0.004), 'rib', w_t, lat_seg=4, lon_seg=8)


def ellipse_rim(mesh, center, radius, tube_r, region, weights, seg=16):
    cx, cy, cz = center
    pts = [(cx + radius * np.cos(a), cy + radius * np.sin(a), cz) for a in np.linspace(0, 2 * np.pi, seg, endpoint=False)]
    out = [np.array(p) - np.array(center) for p in pts]
    tube2(mesh, pts, tube_r, region, weights, seg=5, closed=True, cap=False, outward=out)


def add_breaches(m):
    seat = [
        {'y': -0.170, 'rx': 0.126, 'rz': 0.092, 'w': [(PELVIS, 1.0)]},
        {'y': -0.140, 'rx': 0.150, 'rz': 0.108, 'w': [(PELVIS, 1.0)]},
        {'y': -0.090, 'rx': 0.160, 'rz': 0.116, 'w': [(PELVIS, 1.0)]},
        {'y': -0.030, 'rx': 0.164, 'rz': 0.118, 'w': [(PELVIS, 1.0)]},
        {'y': 0.020, 'rx': 0.164, 'rz': 0.116, 'w': [(PELVIS, 0.6), (TORSO, 0.4)]},
    ]
    loft2(m, seat, 20, 'denim', weights=None, cap_bottom=True, cap_top=True, superellipse=0.9,
          uv_fn=lambda u, v, r, i: uvp('denim', u, 0.05 + 0.45 * v))
    for side in (1, -1):
        spec = [
            (-0.790, 0.108, 0.066, 0.072), (-0.760, 0.108, 0.070, 0.076),
            (-0.680, 0.108, 0.075, 0.081), (-0.600, 0.108, 0.079, 0.085),
            (-0.530, 0.107, 0.079, 0.085), (-0.470, 0.106, 0.086, 0.092),
            (-0.400, 0.104, 0.098, 0.104), (-0.320, 0.102, 0.108, 0.113),
            (-0.240, 0.099, 0.110, 0.116), (-0.160, 0.096, 0.106, 0.112),
            (-0.090, 0.094, 0.098, 0.104), (-0.045, 0.092, 0.088, 0.094),
            (-0.020, 0.090, 0.078, 0.086),
        ]
        rings = []
        for y, cx, rx, rz in spec:
            w = shield_leg_w(y, side)
            rings.append({'y': y, 'cx': side * cx, 'rx': rx, 'rz': rz, 'w': w})
        loft2(m, rings, 16, 'denim', weights=None, cap_bottom=True, cap_top=True, superellipse=0.93,
              uv_fn=lambda u, v, r, i: uvp('denim', u, 0.16 + 0.82 * v))
        # gathered breeches folds above the knee band
        for y, r in ((-0.425, 0.094), (-0.447, 0.090)):
            ring_tube_band(m, side * 0.105, y, r, r * 1.03, 0.0034, 'hoodie', shield_leg_w(y, side), axis='y')
        # knee band with buckle
        yb = -0.505
        wb = shield_leg_w(yb, side)
        loft2(m, [{'y': yb - 0.022, 'cx': side * 0.107, 'rx': 0.083, 'rz': 0.089, 'w': wb},
                  {'y': yb, 'cx': side * 0.107, 'rx': 0.087, 'rz': 0.093, 'w': wb},
                  {'y': yb + 0.022, 'cx': side * 0.107, 'rx': 0.083, 'rz': 0.089, 'w': wb}],
              18, 'leather2', weights=None, cap_bottom=False, cap_top=False, superellipse=0.93,
              uv_rect=(0.0, 0.35, 1.0, 0.65))
        box2(m, (side * (0.107 + 0.086), yb, 0.014), (0.012, 0.034, 0.028), 'metal', wb)
        # small gold buttons on the outer thigh seam
        for y in (-0.18, -0.27, -0.36):
            disc2(m, (side * (0.104 + 0.106), y, 0.018), 0.0075, 'metal', shield_leg_w(y, side), seg=10, axis='x')


def shield_leg_w(y, side):
    from hero_v2_parts import w_leg_y
    return w_leg_y(y, side)


def ring_tube_band(mesh, cx, y, rx, rz, tube_r, region, weights, axis='y', seg=20):
    pts = []
    for i in range(seg):
        a = (i / seg) * np.pi * 2.0
        pts.append((cx + rx * np.cos(a), y, rz * np.sin(a)))
    out = [np.array(p) - np.array((cx, y, 0.0)) for p in pts]
    tube2(mesh, pts, tube_r, region, weights, seg=5, closed=True, cap=False, outward=out)


def add_captain_hair(m, hx=0.99, hz=0.96):
    w = [(HEAD, 1.0)]
    add_hair_cap(m, hx=hx, hz=hz, low=0.664, top=0.836, opening=1.02, bulge=1.06)
    def H(x, y, z):
        return (x * hx, y, z * hz)
    # wavy, swept-back locks under the tricorn
    locks = [
        ([(-0.040, 0.842, 0.038), (-0.010, 0.856, 0.052), (0.022, 0.848, 0.068), (0.052, 0.832, 0.058), (0.076, 0.814, 0.038)],
         [0.014, 0.020, 0.022, 0.019, 0.010], 0.012),
        ([(0.034, 0.834, 0.028), (0.062, 0.816, 0.052), (0.088, 0.792, 0.046), (0.100, 0.764, 0.030), (0.098, 0.738, 0.012)],
         [0.013, 0.019, 0.020, 0.016, 0.008], 0.011),
        ([(-0.050, 0.830, 0.030), (-0.078, 0.808, 0.050), (-0.096, 0.782, 0.040), (-0.102, 0.754, 0.022), (-0.096, 0.728, 0.006)],
         [0.013, 0.019, 0.019, 0.015, 0.007], 0.011),
        ([(0.042, 0.834, -0.032), (0.066, 0.810, -0.070), (0.074, 0.776, -0.096), (0.070, 0.744, -0.102), (0.074, 0.716, -0.094)],
         [0.013, 0.019, 0.020, 0.016, 0.008], 0.011),
        ([(-0.042, 0.834, -0.032), (-0.066, 0.810, -0.070), (-0.074, 0.776, -0.096), (-0.070, 0.744, -0.102), (-0.074, 0.716, -0.094)],
         [0.013, 0.019, 0.020, 0.016, 0.008], 0.011),
        ([(0.0, 0.846, -0.022), (0.026, 0.830, -0.064), (0.040, 0.794, -0.096), (0.036, 0.754, -0.104), (0.026, 0.712, -0.100)],
         [0.014, 0.020, 0.021, 0.017, 0.008], 0.012),
    ]
    for pts, widths, thick in locks:
        ribbon2(m, [H(*p) for p in pts], widths, thick, 'hair', w, outward=(0, 0, -1) if pts[0][2] < 0 else (0, 0, 1),
                seg=8, uv_rect=(0.0, 0.08, 1.0, 0.96))
    for side in (1, -1):
        pts = [H(side * 0.098, 0.726, 0.030), H(side * 0.104, 0.698, 0.026), H(side * 0.100, 0.672, 0.018), H(side * 0.095, 0.648, 0.014)]
        ribbon2(m, pts, [0.013, 0.014, 0.010, 0.005], 0.008, 'hair', w, outward=(side, 0, 0), seg=7)


def add_tricorn(m, hx=0.99, hz=0.96):
    w = [(HEAD, 1.0)]
    # low crown dome that sits on the hair
    crown = [
        {'y': 0.796, 'rx': 0.142 * hx, 'rz': 0.136 * hz, 'cz': -0.008, 'w': w},
        {'y': 0.820, 'rx': 0.134 * hx, 'rz': 0.130 * hz, 'cz': -0.008, 'w': w},
        {'y': 0.840, 'rx': 0.096 * hx, 'rz': 0.096 * hz, 'cz': -0.004, 'w': w},
        {'y': 0.854, 'rx': 0.044, 'rz': 0.044, 'cz': -0.002, 'w': w},
    ]
    loft2(m, crown, 24, 'hoodie', weights=None, cap_bottom=True, cap_top=True, superellipse=0.92,
          uv_fn=lambda u, v, r, i: uvp('hoodie', u, 0.20 + 0.55 * v))
    # hat band with gold braid
    band = [{'y': 0.802, 'rx': 0.143 * hx, 'rz': 0.137 * hz, 'cz': -0.008, 'w': w},
            {'y': 0.820, 'rx': 0.139 * hx, 'rz': 0.133 * hz, 'cz': -0.008, 'w': w}]
    loft2(m, band, 24, 'leather2', weights=None, cap_bottom=False, cap_top=False, superellipse=0.92)
    oval_ring(m, (0.0, 0.821, -0.008), 0.140 * hx, 0.134 * hz, 0.0042, 'metal', w, seg=26, tube_seg=5, axis='y')

    # three rolled brim sections: front peak, two rear corners and the back peak
    P_f = (0.0, 0.812, 0.150)
    P_l = (0.160, 0.848, -0.066)
    P_r = (-0.160, 0.848, -0.066)
    P_b = (0.0, 0.866, -0.150)

    def arc_pts(a, b, bulge_y, bulge_z, n=7):
        pts = []
        for i in range(n):
            t = i / (n - 1)
            x = a[0] + (b[0] - a[0]) * t
            z = a[2] + (b[2] - a[2]) * t + bulge_z * np.sin(np.pi * t)
            y = a[1] + (b[1] - a[1]) * t + bulge_y * np.sin(np.pi * t)
            pts.append((x, y, z))
        return pts

    sections = [
        (P_f, P_l, 0.030, 0.012), (P_l, P_b, 0.016, 0.006),
        (P_b, P_r, 0.016, 0.006), (P_r, P_f, 0.030, 0.012),
    ]
    for a, b, by, bz in sections:
        pts = arc_pts(a, b, by, bz)
        tube2(m, pts, [0.019, 0.024, 0.026, 0.026, 0.025, 0.022, 0.019], 'hoodie', w, seg=9, cap=True,
              outward=(0, 1, 0), uv_fn=lambda t, aa: uvp('hoodie', aa, 0.10 + 0.20 * t))
        # rolled brim inner fold / gold edge braid running just above the roll
        edge = [(p[0], p[1] + 0.020, p[2]) for p in pts]
        tube2(m, edge, 0.0038, 'metal', w, seg=5, cap=True, outward=(0, 1, 0))

    # gold cockade at the front pleat
    ellipsoid2(m, (0.0, 0.842, 0.104), (0.021, 0.023, 0.009), 'metal', w, lat_seg=6, lon_seg=12)
    ellipsoid2(m, (0.0, 0.842, 0.111), (0.009, 0.010, 0.005), 'rib', w, lat_seg=5, lon_seg=8)
    # corner buttons
    for side in (1, -1):
        ellipsoid2(m, (side * 0.164, 0.846, -0.068), (0.013, 0.013, 0.011), 'metal', w, lat_seg=5, lon_seg=8)
    # upturned front peak lip, small and crisp
    tube2(m, [(-0.034, 0.820, 0.142), (0.0, 0.826, 0.154), (0.034, 0.820, 0.142)], 0.010, 'hoodie', w, seg=7, cap=True, outward=(0, 0, 1))


def add_eyepatch(m, hx=0.99, hz=0.96):
    w = [(HEAD, 1.0)]
    # patch on his LEFT eye (x positive in character space)
    cx, cy, cz = 0.0335, 0.642, 0.116
    ellipsoid2(m, (cx, cy, cz), (0.039, 0.034, 0.010), 'frame', w, lat_seg=7, lon_seg=16,
               uv_rect=(0.05, 0.05, 0.95, 0.95))
    oval_ring(m, (cx, cy, cz + 0.003), 0.038, 0.033, 0.0030, 'frame', w, seg=22, tube_seg=5, axis='z')
    # corners where the strap attaches
    for dx, dy in ((-0.031, 0.024), (0.030, -0.022)):
        ellipsoid2(m, (cx + dx, cy + dy, cz), (0.0065, 0.0065, 0.005), 'leather2', w, lat_seg=4, lon_seg=6)
    # Readable leather strap: starts at the top of the patch and climbs across
    # the forehead above both brows to his right temple, then runs round the
    # back of the head under the hat.  It never crosses an eye.
    front = [(0.060, 0.675, 0.107), (0.034, 0.690, 0.115), (0.000, 0.702, 0.116),
             (-0.036, 0.712, 0.107), (-0.068, 0.718, 0.083), (-0.094, 0.721, 0.047),
             (-0.102, 0.720, 0.018)]
    tube2(m, front, 0.0076, 'leather2', w, seg=6, cap=True, outward=(0, 0, 1))
    # second, shorter span from the patch lower edge down to the same side
    # band, hidden under the hat/hair at the back
    lower = [(0.066, 0.616, 0.100), (0.092, 0.634, 0.060), (0.101, 0.688, 0.022), (0.102, 0.720, 0.008)]
    tube2(m, lower, 0.0062, 'leather2', w, seg=6, cap=True, outward=(0, 0, 1))
    band = []
    for i in range(29):
        a = 1.18 + (2 * np.pi - 2.36) * i / 28.0
        band.append((0.104 * np.sin(a) * hx, 0.716 + 0.004 * np.cos(a), -0.004 + 0.106 * np.cos(a) * hz))
    tube2(m, band, 0.0078, 'leather2', w, seg=6, cap=True, outward=(0, 0, 1))
    # small brass buckle on his right temple where the forehead strap joins
    box2(m, (-0.100, 0.719, 0.026), (0.012, 0.024, 0.018), 'metal', w)


def add_captain_beard(m, hx=0.99, hz=0.96):
    w = [(HEAD, 1.0)]
    def H(x, y, z):
        return (x * hx, y, z * hz)
    # sideburn-to-jaw beard, fuller than the old blobby fan
    for side in (1, -1):
        pts = [H(side * 0.097, 0.660, 0.018), H(side * 0.099, 0.634, 0.040),
               H(side * 0.084, 0.602, 0.072), H(side * 0.056, 0.578, 0.094),
               H(side * 0.024, 0.566, 0.104)]
        ribbon2(m, pts, [0.012, 0.017, 0.020, 0.019, 0.012], 0.016, 'hair', w,
                outward=(side * 0.5, 0, 1), seg=8, uv_rect=(0.0, 0.10, 1.0, 0.95))
        # cheek fill so no skin shows between beard and sideburn
        ellipsoid2(m, H(side * 0.078, 0.622, 0.062), (0.018, 0.032, 0.026), 'hair', w, lat_seg=6, lon_seg=10)
    # pointed chin beard
    ellipsoid2(m, H(0.0, 0.566, 0.108), (0.036, 0.022, 0.026), 'hair', w, lat_seg=7, lon_seg=14)
    tube2(m, [H(0.0, 0.558, 0.112), H(0.0, 0.540, 0.114), H(0.0, 0.516, 0.110)],
          [0.022, 0.016, 0.006], 'hair', w, seg=8, cap=True, outward=(0, 0, 1))
    ellipsoid2(m, H(0.0, 0.590, 0.126), (0.030, 0.012, 0.018), 'hair', w, lat_seg=5, lon_seg=12)
    # curled handlebar moustache
    for side in (1, -1):
        pts = [H(side * 0.006, 0.592, 0.138), H(side * 0.026, 0.586, 0.142),
               H(side * 0.050, 0.584, 0.134), H(side * 0.071, 0.594, 0.120),
               H(side * 0.080, 0.608, 0.102), H(side * 0.072, 0.619, 0.094)]
        tube2(m, pts, [0.0072, 0.0094, 0.0096, 0.0084, 0.0062, 0.0034], 'hair', w, seg=8, cap=True,
              outward=(0, 0, 1), uv_rect=(0.0, 0.15, 1.0, 0.75))


def add_rapier(m):
    """Slender swept-guard rapier, modelled around and weighted to the right
    hand (ARM_LR).  Cosmetic only: no collider, no combat data."""
    w = [(ARM_LR, 1.0)]
    rapier_v0 = len(m.pos)
    # grip runs from the pommel down into the cup guard
    top = np.array([-0.266, -0.180, 0.050])
    bot = np.array([-0.270, -0.276, 0.066])
    axis = (bot - top) / np.linalg.norm(bot - top)
    # wrapped grip core
    tube2(m, [top + axis * 0.004, top + (bot - top) * 0.5, bot - axis * 0.004], [0.0112, 0.0108, 0.0116],
          'leather2', w, seg=10, cap=True, outward=(0, 0, 1))
    # spiral wire wrap (ten raised turns)
    wrap = []
    for i in range(41):
        t = i / 40.0
        p = top + (bot - top) * (0.08 + 0.84 * t)
        ang = t * 2 * np.pi * 9.0
        wrap.append((p[0] + 0.0110 * np.cos(ang), p[1], p[2] + 0.0110 * np.sin(ang)))
    tube2(m, wrap, 0.0024, 'tank', w, seg=5, cap=True, outward=(0, 0, 1))
    # faceted pommel with a small cap button
    ellipsoid2(m, tuple(top + np.array([0.0, 0.012, -0.003])), (0.0165, 0.0175, 0.0165), 'metal', w, lat_seg=7, lon_seg=12)
    ellipsoid2(m, tuple(top + np.array([0.0, 0.028, -0.006])), (0.007, 0.008, 0.007), 'gold', w, lat_seg=5, lon_seg=8)
    oval_ring(m, (float(top[0]), float(top[1] + 0.002), float(top[2] - 0.0005)), 0.0125, 0.0125, 0.0026,
              'gold', w, seg=14, tube_seg=5, axis='y')

    # swept cup guard (bell-shaped shell opening toward the blade)
    gx, gz = -0.270, 0.068
    guard = [
        {'y': -0.278, 'cx': gx, 'rz': 0.013, 'rx': 0.014, 'cz': gz, 'w': w},
        {'y': -0.288, 'cx': gx, 'rz': 0.020, 'rx': 0.023, 'cz': gz, 'w': w},
        {'y': -0.300, 'cx': gx, 'rz': 0.025, 'rx': 0.036, 'cz': gz, 'w': w},
        {'y': -0.312, 'cx': gx, 'rz': 0.028, 'rx': 0.043, 'cz': gz, 'w': w},
        {'y': -0.318, 'cx': gx, 'rz': 0.028, 'rx': 0.044, 'cz': gz, 'w': w},
    ]
    loft2(m, guard, 18, 'steel', weights=None, cap_bottom=True, cap_top=True, superellipse=0.96,
          uv_fn=lambda u, v, r, i: uvp('steel', u, 0.05 + 0.38 * v))
    # rolled rim of the cup with restrained highlight
    oval_ring(m, (gx, -0.314, gz), 0.043, 0.028, 0.0042, 'gold', w, seg=22, tube_seg=6, axis='y')
    # dark inside of the cup so the blade emerges from a hollow
    disc2(m, (gx, -0.317, gz), 0.040, 'frame', w, seg=18, axis='y', ry=0.026)
    # knuckle bow sweeping from the cup rim over the fingers to the pommel
    bow = [(-0.270, -0.310, 0.096), (-0.269, -0.284, 0.103), (-0.267, -0.252, 0.100),
           (-0.264, -0.222, 0.090), (-0.262, -0.198, 0.072), (-0.263, -0.180, 0.056)]
    tube2(m, bow, 0.0038, 'steel', w, seg=7, cap=True, outward=(0, 0, 1))
    # quillon finials
    for side in (1, -1):
        tube2(m, [(gx + side * 0.040, -0.310, gz), (gx + side * 0.054, -0.314, gz + 0.002), (gx + side * 0.062, -0.322, gz + 0.004)],
              [0.0056, 0.0046, 0.0026], 'gold', w, seg=6, cap=True, outward=(side, 0, 0))

    # tapered diamond-section blade.  Base is inside the cup, tip stays above the floor.
    base = np.array([-0.270, -0.308, 0.070])
    tip = np.array([-0.238, -0.792, 0.020])
    bax = tip - base
    L = np.linalg.norm(bax)
    xax = np.array([1.0, 0.0, 0.0])
    zax = np.array([0.0, 0.0, 1.0])
    # lean the cross-section slightly so the flat faces catch the key light
    nx = np.array([0.96, 0.0, 0.28])
    nz = np.array([-0.28, 0.0, 0.96])
    ts = [(0.0, 0.0128, 0.0040), (0.12, 0.0118, 0.0037), (0.34, 0.0098, 0.0031),
          (0.58, 0.0078, 0.0026), (0.80, 0.0056, 0.0020), (0.94, 0.0032, 0.0013), (1.0, 0.0008, 0.0005)]
    rings = []
    for t, wdt, thk in ts:
        c = base + bax * t
        ring = [c + nx * wdt, c + nz * thk, c - nx * wdt, c - nz * thk]
        rings.append(ring)
    idx = []
    for j, ring in enumerate(rings):
        t = ts[j][0]
        ids = []
        for k, p in enumerate(ring):
            ids.append(m.add_vert(tuple(p), uvp('steel', 0.10 + 0.80 * (k / 3.0 if k else 0.0), 0.06 + 0.88 * t), w))
        idx.append(ids)
    for j in range(len(idx) - 1):
        lo, hi = idx[j], idx[j + 1]
        for k in range(4):
            kk = (k + 1) % 4
            m.add_quad(lo[k], lo[kk], hi[kk], hi[k])
            m.add_quad(lo[kk], lo[k], hi[k], hi[kk])  # double-sided thin blade
    # tip cap
    tp = m.add_vert(tuple(tip), uvp('steel', 0.5, 0.97), w)
    for k in range(4):
        m.add_face(tp, idx[-1][(k + 1) % 4], idx[-1][k])
    # blade collar where it leaves the cup
    ellipsoid2(m, tuple(base), (0.0115, 0.007, 0.007), 'gold', w, lat_seg=5, lon_seg=10)
    # fuller highlight line running down the upper third
    fpts = [base + bax * t + nz * (thk + 0.0010) for t, thk in ((0.03, 0.0040), (0.18, 0.0036), (0.34, 0.0031))]
    tube2(m, fpts, 0.0016, 'steel', w, seg=4, cap=True, outward=(0, 0, 1))
    # Phase 3 wrist helper: the whole prop rides wristR so the wrist can aim it
    m.tag(rapier_v0, len(m.pos), 'wristR')


def build_captain(m, q, labels):
    cfg = P2_DEFS['captain-catastrophe']['deform']
    add_retargeted(m, q['parts']['body'], q, uv_scale=0.75,
                   deform=region_scale_deform(cfg), keep={'head', 'head_side', 'nose'}, labels=labels)
    add_retargeted(m, q['parts']['eyes'], q, uv_map=uv_eye, deform=eye_deform(cfg))
    add_retargeted(m, q['parts']['brows'], q, uv_map=uv_brow, deform=head_only_deform(cfg))
    add_neck_human(m, scale=0.99)
    add_coat(m)
    add_breaches(m)
    for side in (1, -1):
        add_boot(m, side, style='captain', region='shoe', cuff_region='leather2', sole_region='sole',
                 toe_region='shoe', shaft_top=-0.505)
    for side in (1, -1):
        add_bare_arm(m, side, region='hoodie', radius_scale=1.04, sleeve=True, y_bottom=-0.100,
                     uv_fn=lambda u, v, r, i: uvp('hoodie', u, 0.10 + 0.80 * v))
        add_cuff(m, side, top_y=-0.080, bottom_y=-0.150, radius=0.055, region='hoodie')
        # gold cuff braid + two buttons
        oval_ring(m, (side * 0.250, -0.141, 0.0), 0.061, 0.063, 0.0034, 'metal', [(ARM_LL if side > 0 else ARM_LR, 1.0)],
                  seg=18, tube_seg=5, axis='y')
        for z in (-0.022, 0.022):
            ellipsoid2(m, (side * 0.310, -0.116, z), (0.0048, 0.0075, 0.0075), 'metal',
                       [(ARM_LL if side > 0 else ARM_LR, 1.0)], lat_seg=4, lon_seg=7)
    add_hand(m, side=1, pose='relaxed', scale=1.02, region='skin', wrist=True, helpers=True)
    add_hand(m, side=-1, pose='grip', scale=1.02, region='skin', wrist=True, helpers=True)
    add_captain_hair(m, hx=cfg['head_x'], hz=cfg['head_z'])
    add_captain_beard(m, hx=cfg['head_x'], hz=cfg['head_z'])
    add_eyepatch(m, hx=cfg['head_x'], hz=cfg['head_z'])
    add_tricorn(m, hx=cfg['head_x'], hz=cfg['head_z'])
    add_rapier(m)
    # gold stud in his free ear (his right, x negative)
    ellipsoid2(m, (-0.100, 0.626, 0.010), (0.0050, 0.0065, 0.0050), 'metal', [(HEAD, 1.0)], lat_seg=4, lon_seg=6)
    from hero_phase5 import add_ps2_gear
    add_ps2_gear(m, 'captain-catastrophe', cfg, uvfn=uvp)
