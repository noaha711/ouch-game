"""Phase 03 builders for Midnight Mercy and Crash Nurse (shared core lives in hero_phase_p3_women)."""
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from hero_mesh import PELVIS, TORSO, HEAD, ARM_UL, ARM_LL, ARM_UR, ARM_LR, blend
from hero_v2_atlas import uv, uv_frame, uv_brow, REGIONS, BROW_RECT, FRAME_RECT, W, H
from hero_v2_parts import ellipsoid_custom, tube, panel, box
from hero_phase_p2_viper import _se, _interp, _vnoise, _cloth, loft_fb, loft_z, _ring
from hero_phase_p3_women import (
    Body, _shell, _blend2, _put, _skin_tex, _shade, _mix, paint_face_decal, _leaf_tex,
    uv_face, shell_loft, add_head_p3, add_arm_p3, add_hand_p3, add_leg_p3, add_foot_p3,
    ARM_R, _arm_r_at, _interp_leg, _interp_any, w_arm_pt, w_skirt, _shell_u, FACE_RECT,
    build_jungle_jinx_p3, paint_jinx_atlas,
    THIGH_L, SHIN_L, THIGH_R, SHIN_R,
)
from hero_v2_parts import w_torso_y, w_leg_y, w_arm_y, w_shoulder, w_neck_y, smooth, clamp


def _env_point(env, y, a, off=0.0, superellipse=0.92):
    rx, rzf, rzb, cz = _interp_any(env, y)
    sa, ca = _se(math.sin(a), superellipse), _se(math.cos(a), superellipse)
    rz = rzf if ca >= 0 else rzb
    return ((rx + off) * sa, y, cz + (rz + off) * ca)


# ===================================================================== MIDNIGHT MERCY
MERCY_TORSO = [
    (0.070, 0.124, 0.086, 0.090, 0.000),
    (0.100, 0.112, 0.081, 0.085, 0.000),
    (0.135, 0.104, 0.077, 0.081, 0.001),
    (0.165, 0.102, 0.076, 0.080, 0.001),
    (0.215, 0.110, 0.081, 0.085, 0.002),
    (0.270, 0.123, 0.087, 0.090, 0.004),
    (0.320, 0.134, 0.095, 0.092, 0.006),
    (0.365, 0.140, 0.102, 0.092, 0.008),
    (0.410, 0.142, 0.093, 0.088, 0.004),
    (0.442, 0.160, 0.084, 0.082, 0.000),
    (0.466, 0.124, 0.074, 0.074, -0.004),
    (0.480, 0.086, 0.066, 0.066, -0.006),
    (0.493, 0.056, 0.060, 0.062, -0.008),
]
MERCY_HEAD = [
    (0.588, 0.013, 0.028, 0.024, 0.049),
    (0.598, 0.025, 0.041, 0.034, 0.042),
    (0.612, 0.039, 0.055, 0.045, 0.030),
    (0.630, 0.052, 0.066, 0.057, 0.019),
    (0.650, 0.061, 0.076, 0.069, 0.010),
    (0.672, 0.069, 0.081, 0.080, 0.003),
    (0.696, 0.074, 0.083, 0.090, 0.001),
    (0.720, 0.0745, 0.080, 0.098, -0.002),
    (0.745, 0.072, 0.076, 0.100, -0.004),
    (0.775, 0.065, 0.068, 0.093, -0.006),
    (0.805, 0.052, 0.052, 0.079, -0.008),
    (0.826, 0.030, 0.030, 0.048, -0.008),
    (0.834, 0.007, 0.007, 0.011, -0.008),
]
MERCY = Body(MERCY_TORSO, MERCY_HEAD, arm_cx=0.242, arm_r=0.90, leg_cx=0.094, leg_r=0.95,
             hand_cx=0.240, hand_s=0.97, face_push=(0.85, 0.9, 1.15), neck=(0.94, 0.94))
MERCY_HAIRLINE = [(0, 0.758), (16, 0.770), (36, 0.764), (54, 0.744), (72, 0.716), (92, 0.688),
                  (116, 0.664), (142, 0.648), (180, 0.640)]
MERCY_COAT = [
    (0.100, 0.118, 0.080, 0.086, 0.000),
    (0.040, 0.138, 0.092, 0.100, 0.000),
    (-0.060, 0.150, 0.098, 0.110, 0.000),
    (-0.160, 0.159, 0.103, 0.118, 0.000),
    (-0.270, 0.166, 0.106, 0.124, 0.000),
    (-0.370, 0.172, 0.109, 0.128, 0.000),
    (-0.455, 0.175, 0.110, 0.130, 0.000),
]

MERCY_LOOK = {
    'skin': (224, 190, 172),
    'eye': dict(ey=0.7035, ex=0.0312, w=0.0122, h_up=0.0043, h_lo=0.0031, hood=0.0008, gaze=0.0004, gaze_y=0.0001,
                sclera=(238, 234, 232), iris=((18, 20, 32), (74, 82, 112), (136, 146, 178)), ir=0.0055),
    'liner': dict(line=(14, 12, 20), a=252, thick=0.0025, wing=0.0042, lift=0.0052, flick=0.0028,
                  crease=(120, 86, 86), crease_a=110, lower=(40, 34, 44), lower_a=135, lash_a=215),
    'brow': dict(sides=[
        (-1.0, 0.0120, 0.0545, 0.0024, 0.7226, -0.0032, 0.0038, (20, 16, 22), 232),
        (1.0, 0.0120, 0.0545, 0.0024, 0.7226, -0.0032, 0.0038, (20, 16, 22), 232)]),
    'nose_w': 0.92,
    'lips': dict(w=0.0186, y0=0.6542, lift=0.0012, up=0.0038, dip=0.0010, low=0.0052, peak=0.34,
                 top=(104, 48, 62), mid=(146, 78, 92), bot=(122, 58, 72), line=(40, 18, 26)),
    'blush': ((188, 132, 128), 34),
    'contour': ((112, 82, 80), 92),
    'jaw_line': ((88, 62, 64), 105),
    'lash3d': dict(ey=0.7035, edge=[(-0.0118, -0.0008, 0.0015), (-0.0064, 0.0033, 0.0018), (0.0010, 0.0042, 0.0019),
                                     (0.0072, 0.0033, 0.0018), (0.0120, 0.0019, 0.0016), (0.0162, 0.0038, 0.0005)]),
}


def _mercy_hairline_y(a_deg):
    a = abs((a_deg + 180.0) % 360.0 - 180.0)
    tab = MERCY_HAIRLINE
    for i in range(len(tab) - 1):
        d0, y0 = tab[i]
        d1, y1 = tab[i + 1]
        if d0 <= a <= d1:
            t = (a - d0) / (d1 - d0)
            t = t * t * (3 - 2 * t)
            return y0 + (y1 - y0) * t
    return tab[-1][1]


def add_mercy_hair(m, B):
    """Sleek blue-black hair: scalp cap, long back curtain and two face-framing locks."""
    w_head = [(HEAD, 1.0)]
    rows = []
    for j in range(10):
        t = j / 9.0
        row = []
        for i in range(26):
            a_deg = 360.0 * i / 26
            yh = _mercy_hairline_y(a_deg)
            y = yh + (0.838 - yh) * (t ** 0.85)
            a = 2 * math.pi * i / 26
            off = 0.0085 * (1.0 - 0.45 * t) + 0.010 * math.sin(math.pi * min(1.0, t * 1.1)) * (0.75 + 0.25 * math.cos(2.0 * a + 2.6))
            p = B.head_surface(a, y, off)
            row.append(m.add_vert(p, uv('hair', 0.5 + 0.42 * math.sin(a), 0.12 + 0.74 * t), w_head))
        rows.append(row)
    for j in range(len(rows) - 1):
        lo, hi = rows[j], rows[j + 1]
        for i in range(26):
            k = (i + 1) % 26
            m.add_quad(lo[i], lo[k], hi[k], hi[i])
    c = m.add_vert((0.0, 0.846, -0.008), uv('hair', 0.5, 0.94), w_head)
    for i in range(26):
        k = (i + 1) % 26
        m.add_face(c, rows[-1][i], rows[-1][k])

    # long back curtain: a smooth sheet from crown to mid-back, held to the back low down
    curtain = [
        (0.842, 0.026, 0.026, -0.012),
        (0.820, 0.058, 0.062, -0.016),
        (0.790, 0.078, 0.084, -0.020),
        (0.750, 0.088, 0.094, -0.026),
        (0.700, 0.094, 0.098, -0.034),
        (0.640, 0.099, 0.100, -0.046),
        (0.580, 0.104, 0.098, -0.062),
        (0.520, 0.106, 0.092, -0.076),
        (0.455, 0.106, 0.084, -0.086),
        (0.390, 0.096, 0.072, -0.092),
        (0.345, 0.076, 0.054, -0.094),
    ]
    a0, a1 = math.radians(56), math.radians(304)
    cseg = 14
    cidx = []
    for (y, rx, rz, cz) in curtain:
        ids = []
        th = smooth(0.40, 0.58, y)
        ww = blend((HEAD, th), (TORSO, 1.0 - th))
        for i in range(cseg + 1):
            u = i / cseg
            a = a0 + (a1 - a0) * u
            sx, caz = _se(math.sin(a), 0.94), _se(math.cos(a), 0.94)
            ids.append(m.add_vert((rx * sx, y, cz + rz * caz), uv('hair', 0.08 + 0.84 * u, 0.06 + 0.88 * (1.0 - (y - 0.345) / 0.497)), ww))
        cidx.append(ids)
    for j in range(len(cidx) - 1):
        for i in range(cseg):
            m.add_quad(cidx[j][i], cidx[j][i + 1], cidx[j + 1][i + 1], cidx[j + 1][i])

    # two face-framing locks from the temples to the collarbones
    for side in (1, -1):
        locks = [
            (0.792, 0.038, 0.050, 0.013, 0.0085, 1.0),
            (0.752, 0.068, 0.044, 0.015, 0.0100, 1.0),
            (0.712, 0.080, 0.030, 0.014, 0.0100, 1.0),
            (0.668, 0.082, 0.026, 0.013, 0.0095, 1.0),
            (0.618, 0.076, 0.034, 0.013, 0.0095, 0.75),
            (0.565, 0.070, 0.044, 0.014, 0.0100, 0.50),
            (0.515, 0.064, 0.050, 0.014, 0.0100, 0.30),
            (0.470, 0.058, 0.054, 0.011, 0.0080, 0.12),
        ]
        idx = []
        for (y, xx, zz, rx, rz, hw) in locks:
            ww = blend((HEAD, hw), (TORSO, 1.0 - hw))
            ids = []
            for i in range(10):
                u = i / 10.0
                a = 2 * math.pi * u
                ids.append(m.add_vert((side * xx + rx * _se(math.sin(a), 0.9), y, zz + rz * _se(math.cos(a), 0.9)),
                                      uv('hair', u, 0.15 + 0.7 * ((0.792 - y) / 0.322)), ww))
            idx.append(ids)
        for j in range(len(idx) - 1):
            lo, hi = idx[j], idx[j + 1]
            for i in range(10):
                k = (i + 1) % 10
                m.add_quad(lo[i], lo[k], hi[k], hi[i])
        top = m.add_vert((side * 0.030, 0.800, 0.048), uv('hair', 0.5, 0.1), w_head)
        for i in range(10):
            k = (i + 1) % 10
            m.add_face(top, idx[0][k], idx[0][i])


def slice_panel(m, env, ys, offs, a0, a1, seg, region, helper=None, w0=1.0, w1=0.06,
                double=False, uv_scale_v=(0.05, 0.95), uv_scale_u=(0.04, 0.96), v_from='bottom'):
    v0i = len(m.pos)
    n = len(ys)
    idx = []
    for j, y in enumerate(ys):
        tv = j / float(n - 1)
        if v_from == 'top':
            tv = 1.0 - tv
        ids = []
        for i in range(seg + 1):
            u = i / float(seg)
            a = a0 + (a1 - a0) * u
            p = _env_point(env, y, a, offs[j])
            ids.append(m.add_vert(p, uv(region, uv_scale_u[0] + (uv_scale_u[1] - uv_scale_u[0]) * u,
                                        uv_scale_v[0] + (uv_scale_v[1] - uv_scale_v[0]) * tv), w_skirt(y)))
        idx.append(ids)
    for j in range(n - 1):
        for i in range(seg):
            m.add_quad(idx[j][i], idx[j][i + 1], idx[j + 1][i + 1], idx[j + 1][i])
    if double:
        for j in range(n - 1):
            for i in range(seg):
                q0 = m.add_vert(m.pos[idx[j][i]], uv(region, 0.1, 0.1), w_skirt(ys[j]))
                q1 = m.add_vert(m.pos[idx[j + 1][i]], uv(region, 0.1, 0.1), w_skirt(ys[j + 1]))
                q2 = m.add_vert(m.pos[idx[j + 1][i + 1]], uv(region, 0.1, 0.1), w_skirt(ys[j + 1]))
                q3 = m.add_vert(m.pos[idx[j][i + 1]], uv(region, 0.1, 0.1), w_skirt(ys[j]))
                m.add_quad(q0, q1, q2, q3)
    if helper:
        m.ramp(v0i, len(m.pos), helper, w0, w1)
    return idx


def add_mercy_tails(m, B):
    ys = [-0.455, -0.400, -0.330, -0.250, -0.165, -0.075, 0.005, 0.065, 0.100]
    offs = [0.004, 0.002, 0.000, -0.002, -0.004, -0.006, -0.008, -0.008, -0.006]
    ysl = list(reversed(ys))
    offsl = list(reversed(offs))
    # right-side wrap panel (under): back-right, right hip and right front to -56 deg
    slice_panel(m, MERCY_COAT, ysl, [o + 0.002 for o in offsl], math.radians(176), math.radians(304), 10, 'hoodie', helper='coatR', w0=1.0, w1=0.05, double=True, v_from='top')
    slice_panel(m, MERCY_COAT, ysl, [o + 0.005 for o in offsl], math.radians(-36), math.radians(44), 7, 'hoodie', helper='coatR', w0=1.0, w1=0.05, double=True, v_from='top')
    slice_panel(m, MERCY_COAT, ysl, offsl, math.radians(120), math.radians(182), 5, 'hoodie', helper='coatL', w0=1.0, w1=0.05, double=True, v_from='top')
    # left front wrap panel (on top, crosses the centre): -58 deg round to +124 deg
    off_fl = [o + 0.010 for o in offsl]
    off_fl[-1] = 0.006
    slice_panel(m, MERCY_COAT, ysl, off_fl, math.radians(-36), math.radians(124), 14, 'hoodie', helper='coatL', w0=1.0, w1=0.05, double=True, v_from='top')
    # satin piping: hem edges + the free wrap edge of the left front tail
    w = [(PELVIS, 1.0)]
    for (a0d, a1d, off, helper) in ((122, 181, 0.007, 'coatL'), (178, 304, 0.009, 'coatR'), (302, 326, 0.011, 'coatR'),
                                    (324, 404, 0.011, 'coatR'), (324, 396, 0.010, 'coatL'), (394, 482, 0.019, 'coatL')):
        pts = []
        for k in range(9):
            a = math.radians(a0d + (a1d - a0d) * k / 8.0)
            pts.append(_env_point(MERCY_COAT, -0.452, a, off))
        vv0 = len(m.pos)
        tube(m, pts, [0.0040] * len(pts), 'rib', w, seg=5, cap=True)
        m.tag(vv0, len(m.pos), helper, 1.0)
    edge_pts = [_env_point(MERCY_COAT, y, math.radians(-36), off_fl[i] + 0.002) for i, y in enumerate(ysl)]
    vv0 = len(m.pos)
    tube(m, edge_pts, [0.0044] * len(edge_pts), 'rib', w, seg=5, cap=True)
    m.ramp(vv0, len(m.pos), 'coatL', 0.05, 1.0)


def add_mercy_body(m, B):
    # ink fitted outfit torso shell
    rows = [(0.050, 0.004, 0.004, 0.004), (0.090, 0.004, 0.004, 0.004), (0.150, 0.004, 0.004, 0.004),
            (0.215, 0.004, 0.004, 0.004), (0.270, 0.004, 0.004, 0.004), (0.320, 0.004, 0.004, 0.004),
            (0.365, 0.004, 0.004, 0.004), (0.410, 0.004, 0.004, 0.004), (0.442, 0.003, 0.003, 0.003),
            (0.466, 0.002, 0.002, 0.002), (0.482, 0.002, 0.002, 0.002), (0.493, 0.002, 0.002, 0.002)]
    shell_loft(m, B, rows, 24, 'tank', cap_top=True)
    shell_loft(m, B, [(0.035, 0.005, 0.005, 0.005), (0.070, 0.005, 0.005, 0.005), (0.100, 0.004, 0.004, 0.004)], 24, 'tank')

    # high collar with a satin top edge
    collar = [
        _ring(0.474, 0.086, 0.078, 0.078, -0.008, w_neck_y(0.474)),
        _ring(0.492, 0.070, 0.064, 0.064, -0.009, w_neck_y(0.492)),
        _ring(0.512, 0.062, 0.058, 0.058, -0.008, w_neck_y(0.512)),
        _ring(0.524, 0.060, 0.056, 0.056, -0.007, w_neck_y(0.524)),
    ]
    loft_fb(m, collar, 16, 'tank')
    pts = [(0.061 * _se(math.sin(2 * math.pi * i / 16), 0.92), 0.524, -0.007 + 0.057 * _se(math.cos(2 * math.pi * i / 16), 0.88)) for i in range(16)]
    tube(m, pts, [0.0030] * 16, 'rib', w_neck_y(0.524), seg=5, closed=True, cap=False)

    # upper coat: open-front ink jacket shell over the torso (back and both sides)
    seg = 18
    coat_rows = [(0.108, 0.010), (0.130, 0.013), (0.170, 0.014), (0.215, 0.014), (0.260, 0.014),
                 (0.305, 0.015), (0.350, 0.016), (0.395, 0.016), (0.432, 0.015), (0.460, 0.012),
                 (0.480, 0.008)]
    a0, a1 = 0.34, 2 * math.pi - 0.34
    idx = []
    for j, (y, off) in enumerate(coat_rows):
        ids = []
        for i in range(seg + 1):
            u = i / float(seg)
            a = a0 + (a1 - a0) * u
            r = _shell(B, y, off, off, off, w_torso_y(y) if y >= 0.16 else w_skirt(y))
            sa, ca = _se(math.sin(a), 0.92), _se(math.cos(a), 0.92)
            rz = r['rz'] if ca >= 0 else r['rzb']
            ids.append(m.add_vert((r['cx'] + r['rx'] * sa, y, r['cz'] + rz * ca),
                                  uv('hoodie', 0.05 + 0.9 * u, 0.06 + 0.9 * (j / (len(coat_rows) - 1.0))), r['w']))
        idx.append(ids)
    for j in range(len(idx) - 1):
        for i in range(seg):
            m.add_quad(idx[j][i], idx[j][i + 1], idx[j + 1][i + 1], idx[j + 1][i])

    # sharp folded lapels with satin inner edges on both sides of the opening
    for side in (1, -1):
        lap = [
            (0.498, 0.026, 0.058, 0.014),
            (0.476, 0.034, 0.086, 0.019),
            (0.442, 0.046, 0.112, 0.023),
            (0.398, 0.060, 0.120, 0.025),
            (0.350, 0.052, 0.106, 0.023),
            (0.292, 0.042, 0.088, 0.020),
            (0.228, 0.032, 0.068, 0.016),
            (0.168, 0.025, 0.050, 0.013),
            (0.120, 0.020, 0.036, 0.011),
        ]
        grid = []
        for (y, xi, xo, off) in lap:
            row = []
            xs = [xi, xi + (xo - xi) * 0.36, xi + (xo - xi) * 0.70, xo]
            lifts = [0.0075, 0.0040, 0.0018, 0.0008]
            for k, (xx, lf) in enumerate(zip(xs, lifts)):
                z = B.torso_front_z(y, side * xx, off + lf)
                row.append(m.add_vert((side * xx, y, z), uv('hoodie', 0.15 + 0.7 * (k / 3.0), 0.08 + 0.84 * ((0.498 - y) / 0.378)), w_torso_y(y)))
            grid.append(row)
        for j in range(len(grid) - 1):
            for i in range(3):
                m.add_quad(grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i])
        inner = [B.torso_front_z(y, side * xi, off + 0.0085) for (y, xi, xo, off) in lap]
        pp = [(side * lap[j][1], lap[j][0], inner[j]) for j in range(len(lap))]
        tube(m, pp, [0.0034] * len(pp), 'rib', w_torso_y(0.34), seg=5, cap=True)
        outer = [B.torso_front_z(y, side * xo, off + 0.0012) for (y, xi, xo, off) in lap]
        pp2 = [(side * lap[j][2], lap[j][0], outer[j]) for j in range(len(lap))]
        tube(m, pp2, [0.0026] * len(pp2), 'rib', w_torso_y(0.34), seg=5, cap=True)

    # tailored coat belt at the waist with satin piping and a small steel clasp
    belt = [(0.088, 0.0125), (0.096, 0.0160), (0.108, 0.0170), (0.118, 0.0165), (0.124, 0.0130)]
    bidx = []
    for j, (y, off) in enumerate(belt):
        r = _shell(B, y, off, off, off, w_skirt(y))
        ids = []
        for i in range(26):
            a = 2 * math.pi * i / 26
            sa, ca = _se(math.sin(a), 0.92), _se(math.cos(a), 0.92)
            rz = r['rz'] if ca >= 0 else r['rzb']
            ids.append(m.add_vert((r['rx'] * sa, y, r['cz'] + rz * ca), uv('shoe', i / 26.0 * 2.0, j / 4.0), r['w']))
        bidx.append(ids)
    for j in range(len(bidx) - 1):
        lo, hi = bidx[j], bidx[j + 1]
        for i in range(26):
            k = (i + 1) % 26
            m.add_quad(lo[i], lo[k], hi[k], hi[i])
    for yy, off in ((0.098, 0.0180), (0.116, 0.0180)):
        ring = [B.torso_point(yy, 2 * math.pi * i / 24, off) for i in range(24)]
        tube(m, ring, [0.0020] * 24, 'rib', w_skirt(yy), seg=5, closed=True, cap=False)
    cx_, cy_, cz_ = 0.036, 0.106, B.torso_front_z(0.106, 0.036, 0.019)
    box(m, (cx_, cy_, cz_), (0.036, 0.024, 0.008), 'metal', w_skirt(0.106))


def add_mercy_watch(m, B):
    cx = B.arm_cx
    seg = 12
    y = -0.086
    rr = _arm_r_at(y, B) + 0.0060
    idx = []
    for j, yy in enumerate((-0.100, -0.096, -0.076, -0.072)):
        w = w_arm_pt(cx, yy, 1)
        ids = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            ids.append(m.add_vert((cx + rr * _se(math.sin(a), 0.96), yy, 0.004 + rr * 0.92 * _se(math.cos(a), 0.92)),
                                  uv('shoe', i / seg * 2.0, 0.2 + 0.5 * (j / 3.0)), w))
        idx.append(ids)
    for j in range(len(idx) - 1):
        lo, hi = idx[j], idx[j + 1]
        for i in range(seg):
            k = (i + 1) % seg
            m.add_quad(lo[i], lo[k], hi[k], hi[i])
    # watch case, bezel, painted dial and hands on the 'watch' helper
    v0 = len(m.pos)
    w = [(ARM_LL, 1.0)]
    px, py, pz = 0.287, -0.086, 0.018
    box(m, (px, py, pz), (0.016, 0.034, 0.030), 'metal', w)
    ring = [(px + 0.0085, py + 0.0145 * math.cos(2 * math.pi * i / 14), pz + 0.0130 * math.sin(2 * math.pi * i / 14)) for i in range(14)]
    tube(m, ring, [0.0026] * 14, 'metal', w, seg=5, closed=True, cap=False)
    dial = []
    for j in range(3):
        r = 0.0105 * (1.0 - j * 0.42)
        dial.append([m.add_vert((px + 0.0090 + j * 0.0008, py + r * math.cos(2 * math.pi * i / 14), pz + r * 0.88 * math.sin(2 * math.pi * i / 14)),
                                uv_frame(0.5 + 0.35 * math.cos(2 * math.pi * i / 14) * (1.0 - j * 0.42), 0.5 + 0.35 * math.sin(2 * math.pi * i / 14) * (1.0 - j * 0.42)), w) for i in range(14)])
    for j in range(len(dial) - 1):
        lo, hi = dial[j], dial[j + 1]
        for i in range(14):
            k = (i + 1) % 14
            m.add_quad(lo[i], lo[k], hi[k], hi[i])
    cv = m.add_vert((px + 0.0108, py, pz), uv_frame(0.5, 0.5), w)
    for i in range(14):
        k = (i + 1) % 14
        m.add_face(cv, dial[-1][i], dial[-1][k])
    hx = px + 0.0116
    box(m, (hx, py + 0.0042, pz), (0.0016, 0.0092, 0.0016), 'shoe', w)
    box(m, (hx, py - 0.0012, pz + 0.0030), (0.0016, 0.0016, 0.0078), 'shoe', w)
    m.tag(v0, len(m.pos), 'watch', 1.0)


def add_mercy_legs(m, B, side):
    cx = side * B.leg_cx
    add_leg_p3(m, B, side, 'skin', y_top=0.030, y_bot=-0.700)
    seg = 16
    rows = [(0.060, 0.0052, 'tank'), (0.020, 0.0060, 'tank'), (-0.040, 0.0060, 'tank'), (-0.120, 0.0060, 'tank'),
            (-0.220, 0.0060, 'tank'), (-0.300, 0.0062, 'tank'), (-0.400, 0.0062, 'tank'), (-0.500, 0.0062, 'tank'),
            (-0.560, 0.0068, 'tank'),
            (-0.566, 0.0102, 'shoe'), (-0.604, 0.0100, 'shoe'), (-0.612, 0.0068, 'shoe'), (-0.680, 0.0055, 'shoe'),
            (-0.760, 0.0050, 'shoe'), (-0.840, 0.0045, 'shoe'), (-0.895, 0.0070, 'shoe')]
    idx = []
    for j, (y, off, reg) in enumerate(rows):
        rr = _interp_leg(y) * B.leg_r + off
        w = w_leg_y(y, side)
        ids = []
        for i in range(seg):
            u = i / seg
            a = 2 * math.pi * u
            ids.append(m.add_vert((cx + rr * _se(math.sin(a), 0.95), y, -0.004 + rr * 0.96 * _se(math.cos(a), 0.96)),
                                  uv(reg, u, 0.06 + 0.88 * ((y + 0.895) / 0.955)), w))
        idx.append(ids)
    for j in range(len(idx) - 1):
        lo, hi = idx[j], idx[j + 1]
        for i in range(seg):
            k = (i + 1) % seg
            m.add_quad(lo[i], lo[k], hi[k], hi[i])
    y = -0.572
    rr = _interp_leg(y) * B.leg_r + 0.0125
    pts = [(cx + rr * _se(math.sin(2 * math.pi * i / 16), 0.95), y, -0.004 + rr * 0.96 * _se(math.cos(2 * math.pi * i / 16), 0.96)) for i in range(16)]
    tube(m, pts, [0.0030] * 16, 'rib', w_leg_y(y, side), seg=5, closed=True, cap=False)
    add_foot_p3(m, B, side, region='shoe', cfg=dict(toe=-0.006, len_scale=0.96, width=0.90, heel_y=-0.892))


def add_mercy_sleeves(m, B, side):
    add_arm_p3(m, B, side, 'hoodie', y0=0.434, y1=-0.132, off=0.0060, rscale=1.00, seg=14, cap_top=True)
    cx = side * B.arm_cx
    seg = 12
    idx = []
    for j, y in enumerate((-0.141, -0.137, -0.127, -0.123)):
        r2 = _arm_r_at(y, B) * 1.00 + 0.0060 + 0.0040
        w = w_arm_pt(cx, y, side)
        ids = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            ids.append(m.add_vert((cx + r2 * _se(math.sin(a), 0.96), y, 0.004 + r2 * 0.92 * _se(math.cos(a), 0.92)),
                                  uv('rib', i / seg * 3.0, 0.2 + 0.6 * (j / 3.0)), w))
        idx.append(ids)
    for j in range(len(idx) - 1):
        lo, hi = idx[j], idx[j + 1]
        for i in range(seg):
            k = (i + 1) % seg
            m.add_quad(lo[i], lo[k], hi[k], hi[i])


def build_midnight_mercy_p3(m, cfg):
    B = MERCY
    add_head_p3(m, B, MERCY_LOOK)
    add_mercy_hair(m, B)
    add_mercy_body(m, B)
    add_mercy_tails(m, B)
    for side in (1, -1):
        add_mercy_sleeves(m, B, side)
        add_hand_p3(m, side, cx=side * B.hand_cx, region='skin', hs=B.hand_s, curl_add=2.0)
        add_mercy_legs(m, B, side)
    add_mercy_watch(m, B)


def paint_mercy_atlas(base, normal, defn=None):
    arr = np.array(base).copy()
    _put(arr, REGIONS['hoodie'], _cloth(256, 256, (24, 28, 42), 601, twill=9.0, strength=0.04, sweep=0.05))
    _put(arr, REGIONS['tank'], _cloth(256, 256, (34, 32, 46), 603, twill=0.0, rib=0.05, sweep=0.025))
    _put(arr, REGIONS['rib'], _cloth(256, 64, (112, 122, 146), 605, twill=0.0, sweep=0.16))
    _put(arr, REGIONS['denim'], _cloth(256, 256, (26, 26, 36), 607, twill=6.0, strength=0.04, sweep=0.03))
    _put(arr, REGIONS['leather'], _cloth(256, 192, (44, 34, 38), 609, twill=0.0, sweep=0.08))
    _put(arr, REGIONS['shoe'], _cloth(256, 128, (32, 30, 38), 611, twill=0.0, sweep=0.12))
    _put(arr, REGIONS['sole'], _cloth(256, 64, (20, 20, 24), 613, twill=0.0, tread=0.05))
    _put(arr, REGIONS['skin'], _skin_tex(REGIONS['skin'], MERCY_LOOK['skin'], 615))
    hair = _cloth(256, 256, (14, 14, 24), 617, twill=0.0, sweep=0.10)
    yy, xx = np.mgrid[0:256, 0:256].astype(np.float32)
    strand = 0.5 + 0.5 * np.sin(xx * (2 * math.pi / 7.0) + 2.5 * np.sin(yy * 0.02))
    hair = hair * (0.90 + 0.22 * strand[..., None]) + np.array((22, 26, 48), np.float32)[None, None, :] * (0.30 * strand[..., None] ** 2)
    _put(arr, REGIONS['hair'], hair)
    bx0, by0, bx1, by1 = BROW_RECT
    arr[by0:by1, bx0:bx1] = (16, 14, 20)
    metal = _cloth(256, 64, (150, 154, 164), 619, twill=0.0, sweep=0.06)
    _put(arr, REGIONS['metal'], metal)
    fx = FRAME_RECT[0] - REGIONS['metal'][0]
    arr[REGIONS['metal'][1]:REGIONS['metal'][3], REGIONS['metal'][0] + fx:REGIONS['metal'][2]] = (236, 232, 222)
    _put(arr, REGIONS['eyes'], np.full((64, 64, 3), MERCY_LOOK['lips']['mid'], np.float32))
    _put(arr, FACE_RECT, np.asarray(paint_face_decal(MERCY_LOOK, 512, 3)).astype(np.float32))
    for name in ('hoodie', 'denim', 'leather', 'shoe', 'sole', 'rib', 'metal', 'tank', 'skin'):
        rx0, ry0, rx1, ry1 = REGIONS[name]
        if rx0 >= 4:
            arr[ry0:ry1, rx0 - 4:rx0] = arr[ry0:ry1, rx0:rx0 + 4]
    narr = np.array(normal).copy()
    narr[0:512, 0:512] = (128, 128, 255)
    return Image.fromarray(arr), Image.fromarray(narr)


# ===================================================================== CRASH NURSE
NURSE_TORSO = [
    (0.070, 0.134, 0.092, 0.096, 0.000),
    (0.100, 0.125, 0.089, 0.092, 0.000),
    (0.135, 0.116, 0.086, 0.088, 0.001),
    (0.165, 0.112, 0.084, 0.086, 0.001),
    (0.215, 0.120, 0.088, 0.090, 0.002),
    (0.270, 0.134, 0.095, 0.096, 0.004),
    (0.320, 0.146, 0.104, 0.098, 0.006),
    (0.365, 0.152, 0.111, 0.099, 0.008),
    (0.410, 0.151, 0.101, 0.094, 0.004),
    (0.442, 0.166, 0.089, 0.086, 0.000),
    (0.466, 0.128, 0.078, 0.078, -0.004),
    (0.480, 0.088, 0.068, 0.068, -0.006),
    (0.493, 0.058, 0.062, 0.064, -0.008),
]
NURSE_HEAD = [
    (0.594, 0.019, 0.033, 0.028, 0.047),
    (0.603, 0.031, 0.046, 0.038, 0.040),
    (0.616, 0.044, 0.060, 0.049, 0.028),
    (0.632, 0.058, 0.070, 0.061, 0.017),
    (0.650, 0.068, 0.079, 0.071, 0.009),
    (0.672, 0.076, 0.084, 0.081, 0.003),
    (0.696, 0.081, 0.086, 0.091, 0.001),
    (0.720, 0.0805, 0.083, 0.098, -0.002),
    (0.745, 0.077, 0.079, 0.100, -0.004),
    (0.775, 0.070, 0.071, 0.094, -0.006),
    (0.805, 0.055, 0.055, 0.080, -0.008),
    (0.827, 0.031, 0.031, 0.049, -0.008),
    (0.835, 0.008, 0.008, 0.012, -0.008),
]
NURSE = Body(NURSE_TORSO, NURSE_HEAD, arm_cx=0.244, arm_r=0.96, leg_cx=0.102, leg_r=1.00,
             hand_cx=0.244, hand_s=1.0, face_push=(1.05, 1.0, 1.0), neck=(1.0, 1.0))
NURSE_HAIRLINE = [(0, 0.772), (16, 0.774), (34, 0.762), (52, 0.740), (70, 0.714), (92, 0.688),
                  (116, 0.664), (142, 0.648), (180, 0.636)]

NURSE_LOOK = {
    'skin': (218, 166, 128),
    'eye': dict(ey=0.7035, ex=0.0316, w=0.0130, h_up=0.0052, h_lo=0.0036, hood=0.0, gaze=0.0, gaze_y=0.0002,
                sclera=(244, 240, 234), iris=((14, 34, 22), (58, 124, 66), (128, 188, 106)), ir=0.0062),
    'liner': dict(line=(30, 18, 14), a=250, thick=0.0022, wing=0.0026, lift=0.0046, flick=0.0014,
                  crease=(150, 96, 72), crease_a=110, lower=(74, 42, 30), lower_a=130, lash_a=225),
    'brow': dict(sides=[
        (-1.0, 0.0120, 0.0550, 0.0038, 0.7248, -0.0018, 0.0044, (86, 46, 24), 232),
        (1.0, 0.0120, 0.0550, 0.0038, 0.7248, -0.0018, 0.0044, (86, 46, 24), 232)]),
    'nose_w': 0.98,
    'lips': dict(w=0.0230, y0=0.6540, lift=0.0034, up=0.0046, dip=0.0013, low=0.0074, peak=0.35,
                 top=(190, 78, 82), mid=(228, 120, 114), bot=(202, 90, 90), line=(92, 32, 34)),
    'blush': ((240, 142, 122), 84),
    'contour': ((196, 138, 104), 46),
    'freckles': ((148, 94, 66), 105, 17),
    'lash3d': dict(ey=0.7035, edge=[(-0.0124, -0.0008, 0.0016), (-0.0068, 0.0036, 0.0019), (0.0010, 0.0047, 0.0020),
                                     (0.0078, 0.0037, 0.0019), (0.0128, 0.0020, 0.0017), (0.0168, 0.0040, 0.0005)]),
}


def _nurse_hairline_y(a_deg):
    a = abs((a_deg + 180.0) % 360.0 - 180.0)
    tab = NURSE_HAIRLINE
    for i in range(len(tab) - 1):
        d0, y0 = tab[i]
        d1, y1 = tab[i + 1]
        if d0 <= a <= d1:
            t = (a - d0) / (d1 - d0)
            t = t * t * (3 - 2 * t)
            return y0 + (y1 - y0) * t
    return tab[-1][1]


def add_nurse_hair(m, B):
    """Copper hair swept into a high bun under a white cap with a red cross."""
    w = [(HEAD, 1.0)]
    rows = []
    for j in range(10):
        t = j / 9.0
        row = []
        for i in range(26):
            a_deg = 360.0 * i / 26
            yh = _nurse_hairline_y(a_deg)
            y = yh + (0.838 - yh) * (t ** 0.85)
            a = 2 * math.pi * i / 26
            off = 0.0085 * (1.0 - 0.40 * t) + 0.006 * math.sin(math.pi * min(1.0, t * 1.1)) * (0.8 + 0.2 * math.cos(2.0 * a + 1.2))
            p = B.head_surface(a, y, off)
            row.append(m.add_vert(p, uv('hair', 0.5 + 0.42 * math.sin(a), 0.12 + 0.74 * t), w))
        rows.append(row)
    for j in range(len(rows) - 1):
        lo, hi = rows[j], rows[j + 1]
        for i in range(26):
            k = (i + 1) % 26
            m.add_quad(lo[i], lo[k], hi[k], hi[i])
    c = m.add_vert((0.0, 0.846, -0.008), uv('hair', 0.5, 0.94), w)
    for i in range(26):
        k = (i + 1) % 26
        m.add_face(c, rows[-1][i], rows[-1][k])

    # side-swept fringe across the forehead (her left part to right temple)
    fseg = 7
    frows = 5
    grid = []
    for j in range(frows):
        tj = j / (frows - 1.0)
        y0 = 0.804 + 0.001 * tj
        y1 = 0.748 - 0.004 * tj
        ids = []
        for i in range(fseg + 1):
            u = i / float(fseg)
            y = y0 + (y1 - y0) * u
            a = 0.90 - 1.56 * u + 0.10 * tj
            off = 0.0115 + 0.0040 * math.sin(math.pi * u) + 0.0018 * tj
            p = B.head_surface(a, y, off)
            ids.append(m.add_vert(p, uv('hair', 0.10 + 0.80 * u, 0.12 + 0.34 * tj), w))
        grid.append(ids)
    for j in range(frows - 1):
        for i in range(fseg):
            m.add_quad(grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i])

    # copper bun at the crown back
    ellipsoid_custom(m, (0.0, 0.872, -0.036), (0.038, 0.032, 0.038), 'hair', w, lat_seg=7, lon_seg=12,
                     uv_fn=lambda u, v: uv('hair', 0.2 + 0.6 * u, 0.2 + 0.6 * v))
    for k, (ph, r) in enumerate(((0.0, 0.036), (1.1, 0.030))):
        pts = []
        for i in range(14):
            a = ph + 2 * math.pi * i / 13.0
            pts.append((r * math.cos(a), 0.872 + 0.013 * math.sin(2 * a + ph), -0.036 + r * 0.96 * math.sin(a)))
        tube(m, pts, [0.0075] * 14, 'hair', w, seg=4, cap=False, closed=True,
             uv_fn=lambda t, a: uv('hair', 0.2 + 0.6 * ((a + 1) % 1), 0.3 + 0.4 * t))

    # white cap perched on the crown over the bun, plain 'rib' with a red cross
    cap_rows = [(0.842, -0.018, 0.074, 0.076), (0.868, -0.022, 0.064, 0.066), (0.892, -0.028, 0.046, 0.048),
                (0.906, -0.032, 0.020, 0.021)]
    cidx = []
    for j, (y, cz, rx, rz) in enumerate(cap_rows):
        ids = []
        for i in range(16):
            a = 2 * math.pi * i / 16
            ids.append(m.add_vert((rx * _se(math.sin(a), 0.92), y, cz + rz * _se(math.cos(a), 0.92)),
                                  uv('rib', i / 16.0 * 2.0, 0.05 + 0.9 * (j / 3.0)), w))
        cidx.append(ids)
    for j in range(len(cidx) - 1):
        lo, hi = cidx[j], cidx[j + 1]
        for i in range(16):
            k = (i + 1) % 16
            m.add_quad(lo[i], lo[k], hi[k], hi[i])
    top = m.add_vert((0.0, 0.910, -0.032), uv('rib', 0.5, 0.95), w)
    for i in range(16):
        k = (i + 1) % 16
        m.add_face(top, cidx[-1][i], cidx[-1][k])
    # red cross on the front of the cap ('frame' region is red in the nurse atlas)
    cz_f = -0.022 + 0.066
    box(m, (0.0, 0.874, cz_f - 0.002), (0.0085, 0.026, 0.006), 'frame', w)
    box(m, (0.0, 0.874, cz_f - 0.002), (0.026, 0.0085, 0.006), 'frame', w)


def add_nurse_body(m, B):
    # skin torso core
    rows = [(0.060, 0.003, 0.003, 0.003), (0.120, 0.003, 0.003, 0.003), (0.200, 0.003, 0.003, 0.003),
            (0.280, 0.003, 0.003, 0.003), (0.350, 0.003, 0.003, 0.003), (0.410, 0.003, 0.003, 0.003),
            (0.442, 0.002, 0.002, 0.002), (0.466, 0.001, 0.001, 0.001), (0.482, 0.0, 0.0, 0.0), (0.493, 0.0, 0.0, 0.0)]
    shell_loft(m, B, rows, 24, 'skin', cap_top=True)
    # shorts pelvis + legs
    shell_loft(m, B, [(0.010, 0.0055, 0.0055, 0.0055), (0.045, 0.0060, 0.0060, 0.0060), (0.080, 0.0055, 0.0055, 0.0055),
                      (0.115, 0.0045, 0.0045, 0.0045)], 24, 'denim')
    for side in (1, -1):
        cx = side * B.leg_cx
        seg = 14
        idx = []
        for j, (y, off) in enumerate(((0.080, 0.0050), (0.040, 0.0052), (-0.020, 0.0054), (-0.080, 0.0058),
                                      (-0.130, 0.0062), (-0.158, 0.0064), (-0.170, 0.0092), (-0.178, 0.0072))):
            rr = _interp_leg(y) * B.leg_r + off
            w = w_leg_y(y, side)
            ids = []
            for i in range(seg):
                u = i / seg
                a = 2 * math.pi * u
                ids.append(m.add_vert((cx + rr * _se(math.sin(a), 0.95), y, -0.004 + rr * 0.96 * _se(math.cos(a), 0.96)),
                                      uv('denim', u, 0.10 + 0.8 * ((0.080 - y) / 0.276)), w))
            idx.append(ids)
        for j in range(len(idx) - 1):
            lo, hi = idx[j], idx[j + 1]
            for i in range(seg):
                k = (i + 1) % seg
                m.add_quad(lo[i], lo[k], hi[k], hi[i])
        # hem stitch line
        y = -0.172
        rr = _interp_leg(y) * B.leg_r + 0.0098
        pts = [(cx + rr * _se(math.sin(2 * math.pi * i / 16), 0.95), y, -0.004 + rr * 0.96 * _se(math.cos(2 * math.pi * i / 16), 0.96)) for i in range(16)]
        tube(m, pts, [0.0030] * 16, 'rib', w_leg_y(y, side), seg=5, closed=True, cap=False)

    # fitted ivory wrap tunic with a softly flared hem
    seg = 26
    trows = [(0.040, 0.0125), (0.062, 0.0105), (0.095, 0.0088), (0.125, 0.0072), (0.155, 0.0060),
             (0.185, 0.0060), (0.215, 0.0066), (0.255, 0.0070), (0.295, 0.0072), (0.330, 0.0076),
             (0.365, 0.0078), (0.400, 0.0070), (0.430, 0.0060), (0.455, 0.0050), (0.475, 0.0040),
             (0.486, 0.0034), (0.493, 0.0030)]
    idx = []
    for j, (y, off) in enumerate(trows):
        r = _shell(B, y, off, off, off, w_torso_y(y) if y >= 0.16 else w_skirt(y))
        ids = []
        for i in range(seg):
            u = i / seg
            a = 2 * math.pi * u
            sa, ca = _se(math.sin(a), 0.92), _se(math.cos(a), 0.92)
            rz = r['rz'] if ca >= 0 else r['rzb']
            ids.append(m.add_vert((r['cx'] + r['rx'] * sa, y, r['cz'] + rz * ca),
                                  uv('hoodie', u, 0.04 + 0.90 * (j / (len(trows) - 1.0))), r['w']))
        idx.append(ids)
    for j in range(len(idx) - 1):
        lo, hi = idx[j], idx[j + 1]
        for i in range(seg):
            k = (i + 1) % seg
            m.add_quad(lo[i], lo[k], hi[k], hi[i])
    # coral hem piping
    hem = [B.torso_point(0.043, 2 * math.pi * i / 26, 0.0145) for i in range(26)]
    tube(m, hem, [0.0042] * 26, 'tank', w_skirt(0.043), seg=5, closed=True, cap=False)

    # wrap overlay panel: diagonal free edge from her left collar down to her right hip
    wrap_rows = [(0.470, 0.42, 3.00, 0.0042), (0.440, 0.10, 2.50, 0.0050), (0.395, -0.16, 2.00, 0.0055),
                 (0.340, -0.34, 1.70, 0.0060), (0.280, -0.50, 1.50, 0.0062), (0.220, -0.64, 1.50, 0.0062),
                 (0.160, -0.78, 1.60, 0.0060), (0.100, -0.92, 1.90, 0.0062), (0.052, -1.04, 2.20, 0.0065)]
    wseg = 9
    widx = []
    for j, (y, a_free, a_fix, off) in enumerate(wrap_rows):
        ids = []
        for i in range(wseg + 1):
            u = i / float(wseg)
            a = a_free + (a_fix - a_free) * u
            p = B.torso_point(y, a, off + 0.0075)
            ids.append(m.add_vert(p, uv('hoodie', 0.05 + 0.90 * u, 0.06 + 0.88 * (j / (len(wrap_rows) - 1.0))),
                                  w_torso_y(y) if y >= 0.16 else w_skirt(y)))
        widx.append(ids)
    for j in range(len(widx) - 1):
        for i in range(wseg):
            m.add_quad(widx[j][i], widx[j][i + 1], widx[j + 1][i + 1], widx[j + 1][i])
    # coral piping along the free wrap edge + three buttons
    pipe = [B.torso_point(y, a_free, off + 0.0125) for (y, a_free, a_fix, off) in wrap_rows]
    tube(m, pipe, [0.0046] * len(pipe), 'tank', w_torso_y(0.30), seg=5, cap=True)
    for (y, a_free, a_fix, off) in (wrap_rows[2], wrap_rows[4], wrap_rows[6]):
        bp = B.torso_point(y, a_free + 0.24, off + 0.0120)
        ellipsoid_custom(m, bp, (0.0085, 0.0085, 0.0055), 'rib', w_torso_y(y), lat_seg=4, lon_seg=8,
                         uv_fn=lambda u, v: uv('rib', 0.3 + 0.4 * u, 0.3 + 0.4 * v))

    # defined collar: stand band with coral top edge plus two pointed collar tips
    collar = [
        _ring(0.468, 0.088, 0.080, 0.080, -0.004, w_neck_y(0.468)),
        _ring(0.490, 0.073, 0.067, 0.067, -0.006, w_neck_y(0.490)),
        _ring(0.508, 0.067, 0.062, 0.062, -0.006, w_neck_y(0.508)),
    ]
    loft_fb(m, collar, 16, 'hoodie')
    ctop = [(0.067 * _se(math.sin(2 * math.pi * i / 16), 0.92), 0.508, -0.006 + 0.062 * _se(math.cos(2 * math.pi * i / 16), 0.92)) for i in range(16)]
    tube(m, ctop, [0.0030] * 16, 'tank', w_neck_y(0.508), seg=5, closed=True, cap=False)
    for side in (1, -1):
        tip_rows = [(0.478, 0.020, 0.064, 0.008), (0.460, 0.026, 0.086, 0.011), (0.438, 0.034, 0.098, 0.013),
                    (0.414, 0.044, 0.094, 0.013), (0.394, 0.056, 0.080, 0.012)]
        tg = []
        for (y, xi, xo, off) in tip_rows:
            row = []
            for k, (xx, lf) in enumerate(((xi, 0.0055), (xi + (xo - xi) * 0.45, 0.0030), (xo, 0.0012))):
                z = B.torso_front_z(y, side * xx, off + lf)
                row.append(m.add_vert((side * xx, y, z), uv('hoodie', 0.15 + 0.7 * (k / 2.0), 0.1 + 0.8 * ((0.478 - y) / 0.084)), w_torso_y(y)))
            tg.append(row)
        for j in range(len(tg) - 1):
            for i in range(2):
                m.add_quad(tg[j][i], tg[j][i + 1], tg[j + 1][i + 1], tg[j + 1][i])
        pass

    # pulse-line badge on her left chest
    bseg = 5
    bgrid = []
    for j in range(bseg + 1):
        v = j / float(bseg)
        y = 0.352 + 0.056 * v
        row = []
        for i in range(bseg + 1):
            u = i / float(bseg)
            a = 0.31 + 0.31 * u
            p = B.torso_point(y, a, 0.0165)
            row.append(m.add_vert(p, uv('eyes', 0.04 + 0.92 * u, 0.96 - 0.92 * v), w_torso_y(y)))
        bgrid.append(row)
    for j in range(bseg):
        for i in range(bseg):
            m.add_quad(bgrid[j][i], bgrid[j][i + 1], bgrid[j + 1][i + 1], bgrid[j + 1][i])

    # anchored stethoscope: tubing on the tunic surface, chest piece at her left ribs
    wt = [(TORSO, 1.0)]
    for side in (1, -1):
        path = [(side * 0.056, 0.516, -0.030), (side * 0.074, 0.500, 0.010), (side * 0.076, 0.482, 0.036)]
        for yy, aa in ((0.458, 0.66), (0.438, 0.56), (0.416, 0.46), (0.392, 0.36), (0.368, 0.27), (0.342, 0.19),
                       (0.318, 0.13), (0.300, 0.08), (0.288, 0.04)):
            path.append(B.torso_point(yy, side * aa, 0.020))
        tube(m, path, [0.0050] * len(path), 'denim', wt, seg=6, cap=True)
        ellipsoid_custom(m, (side * 0.060, 0.513, 0.000), (0.0085, 0.0085, 0.0090), 'denim', wt, lat_seg=4, lon_seg=8)
    lead = [B.torso_point(0.284, 0.02, 0.024), B.torso_point(0.276, 0.16, 0.026), B.torso_point(0.268, 0.30, 0.027),
            B.torso_point(0.262, 0.42, 0.026)]
    tube(m, lead, [0.0052, 0.0050, 0.0048, 0.0046], 'denim', wt, seg=6, cap=True)
    cp = B.torso_point(0.262, 0.44, 0.028)
    ellipsoid_custom(m, cp, (0.017, 0.019, 0.0075), 'metal', wt, lat_seg=6, lon_seg=12,
                     uv_fn=lambda u, v: uv('metal', 0.08 + 0.32 * u, 0.2 + 0.6 * v))
    ellipsoid_custom(m, (cp[0], cp[1], cp[2] + 0.0060), (0.0105, 0.0115, 0.0045), 'rib', wt, lat_seg=5, lon_seg=10,
                     uv_fn=lambda u, v: uv('rib', 0.3 + 0.4 * u, 0.3 + 0.4 * v))


def add_nurse_sleeves(m, B, side):
    cx = side * B.arm_cx
    seg = 14
    # short tailored sleeve with a rolled hem and a single coral piping ring
    srows = [(0.438, 0.011), (0.410, 0.012), (0.370, 0.012), (0.335, 0.011), (0.308, 0.010), (0.298, 0.0130), (0.290, 0.0130)]
    idx = []
    for j, (y, off) in enumerate(srows):
        rr = _arm_r_at(y, B) * 1.0 + off
        w = w_arm_pt(cx, y, side)
        cxs = cx - side * 0.020 * smooth(0.385, 0.428, y)
        ids = []
        for i in range(seg):
            u = i / seg
            a = 2 * math.pi * u
            ids.append(m.add_vert((cxs + rr * _se(math.sin(a), 0.96), y, 0.004 + rr * 0.92 * _se(math.cos(a), 0.92)),
                                  uv('hoodie', u, 0.06 + 0.86 * (j / (len(srows) - 1.0))), w))
        idx.append(ids)
    for j in range(len(idx) - 1):
        lo, hi = idx[j], idx[j + 1]
        for i in range(seg):
            k = (i + 1) % seg
            m.add_quad(lo[i], lo[k], hi[k], hi[i])
    # sleeve head cap blending into the shoulder
    from hero_mesh import TORSO as _TORSO, ARM_UL as _UL, ARM_UR as _UR
    wsh = blend((_TORSO, 0.48), (_UL if side > 0 else _UR, 0.52))
    ellipsoid_custom(m, (cx - side * 0.030, 0.412, 0.002), (0.064 * B.arm_r + 0.008, 0.052 * B.arm_r + 0.008, 0.050 * B.arm_r + 0.008),
                     'hoodie', wsh, lat_seg=6, lon_seg=11, uv_fn=lambda u, v: uv('hoodie', u, 0.74 + 0.18 * v))
    yh = 0.288
    rh = _arm_r_at(yh, B) + 0.0152
    pts = [(cx + rh * _se(math.sin(2 * math.pi * i / 16), 0.96), yh, 0.004 + rh * 0.92 * _se(math.cos(2 * math.pi * i / 16), 0.92)) for i in range(16)]
    tube(m, pts, [0.0036] * 16, 'tank', w_arm_pt(cx, yh, side), seg=5, closed=True, cap=False)


def add_nurse_legs(m, B, side):
    add_leg_p3(m, B, side, 'skin', y_top=0.030, y_bot=-0.885)
    cx = side * B.leg_cx
    seg = 14
    # short ivory sock with a coral stripe
    srows = [(-0.812, 0.0068), (-0.820, 0.0060), (-0.858, 0.0060), (-0.876, 0.0068)]
    idx = []
    for j, (y, off) in enumerate(srows):
        rr = _interp_leg(y) * B.leg_r + off
        w = w_leg_y(y, side)
        ids = []
        for i in range(seg):
            u = i / seg
            a = 2 * math.pi * u
            ids.append(m.add_vert((cx + rr * _se(math.sin(a), 0.95), y, -0.004 + rr * 0.96 * _se(math.cos(a), 0.96)),
                                  uv('rib', u, 0.15 + 0.7 * (j / 3.0)), w))
        idx.append(ids)
    for j in range(len(idx) - 1):
        lo, hi = idx[j], idx[j + 1]
        for i in range(seg):
            k = (i + 1) % seg
            m.add_quad(lo[i], lo[k], hi[k], hi[i])
    y = -0.817
    rr = _interp_leg(y) * B.leg_r + 0.0078
    pts = [(cx + rr * _se(math.sin(2 * math.pi * i / 14), 0.95), y, -0.004 + rr * 0.96 * _se(math.cos(2 * math.pi * i / 14), 0.96)) for i in range(14)]
    tube(m, pts, [0.0024] * 14, 'tank', w_leg_y(y, side), seg=5, closed=True, cap=False)
    # rounded ivory shoe
    add_foot_p3(m, B, side, region='shoe', cfg=dict(toe=0.004, len_scale=1.00, width=1.00, heel_y=-0.895))


def add_nurse_gloves(m, B, side):
    add_hand_p3(m, side, cx=side * B.hand_cx, region='rib', hs=B.hand_s, curl_add=0.0)
    cx = side * B.arm_cx
    seg = 12
    # fitted glove cuff with a slim coral edge
    rows = [(-0.141, 0.0050), (-0.136, 0.0078), (-0.112, 0.0078), (-0.100, 0.0062), (-0.096, 0.0048)]
    idx = []
    for j, (y, off) in enumerate(rows):
        rr = _arm_r_at(y, B) + off
        w = w_arm_pt(cx, y, side)
        ids = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            ids.append(m.add_vert((cx + rr * _se(math.sin(a), 0.96), y, 0.004 + rr * 0.92 * _se(math.cos(a), 0.92)),
                                  uv('rib', i / seg * 2.0, 0.25 + 0.5 * (j / 4.0)), w))
        idx.append(ids)
    for j in range(len(idx) - 1):
        lo, hi = idx[j], idx[j + 1]
        for i in range(seg):
            k = (i + 1) % seg
            m.add_quad(lo[i], lo[k], hi[k], hi[i])
    y = -0.134
    rr = _arm_r_at(y, B) + 0.0088
    pts = [(cx + rr * _se(math.sin(2 * math.pi * i / 12), 0.96), y, 0.004 + rr * 0.92 * _se(math.cos(2 * math.pi * i / 12), 0.92)) for i in range(12)]
    tube(m, pts, [0.0022] * 12, 'tank', w_arm_pt(cx, y, side), seg=5, closed=True, cap=False)


def add_nurse_clipboard(m, B):
    """Clipboard in the left hand: board, paper, clip, header, lines, two tick boxes and ticks."""
    w = [(ARM_LL, 1.0)]
    cx, cy, cz = 0.247, -0.330, 0.072
    W_, H_, D_ = 0.196, 0.282, 0.016
    v0 = len(m.pos)
    box(m, (cx, cy, cz), (W_, H_, D_), 'leather', w)
    # slim metal edge guards
    box(m, (cx + W_ * 0.5 - 0.004, cy, cz), (0.008, H_ + 0.002, D_ + 0.006), 'metal', w)
    box(m, (cx - W_ * 0.5 + 0.004, cy, cz), (0.008, H_ + 0.002, D_ + 0.006), 'metal', w)
    # paper stack
    box(m, (cx, cy + 0.006, cz + D_ * 0.5 + 0.003), (W_ - 0.030, H_ - 0.036, 0.005), 'rib', w)
    box(m, (cx, cy + 0.004, cz + D_ * 0.5 + 0.0065), (W_ - 0.036, H_ - 0.044, 0.0025), 'rib', w)
    pz = cz + D_ * 0.5 + 0.0085
    # coral header strip + printed rows
    box(m, (cx, cy + H_ * 0.5 - 0.046, pz), (W_ - 0.064, 0.018, 0.0022), 'tank', w)
    for k in range(5):
        box(m, (cx - 0.004, cy + 0.028 - k * 0.030, pz), (W_ - 0.096, 0.0042, 0.0016), 'metal', w)
    # two tick boxes
    for by in (-0.271, -0.323):
        box(m, (cx - 0.039, by, pz), (0.042, 0.036, 0.0032), 'metal', w)
        box(m, (cx - 0.039, by, pz + 0.0022), (0.033, 0.027, 0.0020), 'rib', w)
    # metal clip at the top
    box(m, (cx, cy + H_ * 0.5 - 0.006, cz + D_ * 0.5 + 0.008), (0.092, 0.038, 0.020), 'metal', w)
    ellipsoid_custom(m, (cx, cy + H_ * 0.5 + 0.016, cz + D_ * 0.5 + 0.006), (0.026, 0.013, 0.018), 'metal', w, lat_seg=4, lon_seg=8)
    box(m, (cx, cy + H_ * 0.5 + 0.006, cz + D_ * 0.5 + 0.020), (0.050, 0.022, 0.007), 'metal', w)
    # tick marks scale around their helper pivots
    for idx_, (mx, my) in enumerate(((cx - 0.039, -0.271), (cx - 0.039, -0.323))):
        helper = 'mark%dL' % (idx_ + 1)
        mv0 = len(m.pos)
        zt = pz + 0.0038
        tube(m, [(mx - 0.012, my + 0.005, zt), (mx - 0.003, my - 0.006, zt + 0.001),
                 (mx + 0.015, my + 0.015, zt)], [0.0042, 0.0048, 0.0038], 'tank', w, seg=5, cap=True, outward=(0, 0, 1))
        m.tag(mv0, len(m.pos), helper, 1.0)


def add_nurse_pen(m, B):
    w = [(ARM_LR, 1.0)]
    v0 = len(m.pos)
    x, y0, y1, z = -0.236, -0.156, -0.284, 0.074
    tube(m, [(x, y0, z), (x, y1, z)], [0.0082, 0.0072], 'rib', w, seg=8, cap=True, outward=(0, 0, 1))
    tube(m, [(x, y0 + 0.004, z), (x, y0 + 0.054, z)], [0.0092, 0.0092], 'tank', w, seg=8, cap=True, outward=(0, 0, 1))
    tube(m, [(x, y0 + 0.048, z), (x, y0 + 0.056, z)], [0.0100, 0.0100], 'metal', w, seg=8, cap=True, outward=(0, 0, 1))
    box(m, (x + 0.010, y0 + 0.028, z), (0.005, 0.038, 0.007), 'metal', w)
    tube(m, [(x, y1, z), (x, y1 - 0.022, z)], [0.0068, 0.0022], 'metal', w, seg=7, cap=True, outward=(0, 0, 1))
    box(m, (x, y1 - 0.023, z), (0.003, 0.006, 0.003), 'shoe', w)


def build_crash_nurse_p3(m, cfg):
    B = NURSE
    add_head_p3(m, B, NURSE_LOOK)
    add_nurse_hair(m, B)
    add_nurse_body(m, B)
    for side in (1, -1):
        add_arm_p3(m, B, side, 'skin')
        add_nurse_sleeves(m, B, side)
        add_nurse_gloves(m, B, side)
        add_nurse_legs(m, B, side)
    add_nurse_clipboard(m, B)
    add_nurse_pen(m, B)


def _paint_nurse_badge(arr):
    x0, y0, x1, y1 = REGIONS['eyes']
    w, h = x1 - x0, y1 - y0
    ss = 4
    img = Image.new('RGB', (w * ss, h * ss), (30, 112, 122))
    d = ImageDraw.Draw(img)
    Wp, Hp = w * ss, h * ss
    # rounded white border
    d.rounded_rectangle([3 * ss, 3 * ss, Wp - 3 * ss, Hp - 3 * ss], radius=9 * ss, outline=(244, 242, 236), width=3 * ss)
    # coral pulse line: flat - small dip - tall spike - dip - flat
    pts = [(8, 36), (18, 36), (22, 42), (26, 36), (31, 36), (36, 14), (41, 54), (46, 28), (50, 36), (56, 36)]
    pp = [(px * ss * w / 64.0, py * ss * h / 64.0) for px, py in pts]
    d.line(pp, fill=(250, 148, 124), width=4 * ss, joint='curve')
    img = img.resize((w, h), Image.LANCZOS)
    _put(arr, REGIONS['eyes'], np.asarray(img).astype(np.float32))


def paint_nurse_atlas(base, normal, defn=None):
    arr = np.array(base).copy()
    _put(arr, REGIONS['hoodie'], _cloth(256, 256, (234, 226, 208), 701, twill=8.0, strength=0.035, sweep=0.03))
    _put(arr, REGIONS['tank'], _cloth(256, 256, (230, 108, 90), 703, twill=0.0, rib=0.05, sweep=0.04))
    _put(arr, REGIONS['rib'], _cloth(256, 64, (246, 244, 238), 705, twill=0.0, rib=0.035))
    _put(arr, REGIONS['denim'], _cloth(256, 256, (42, 118, 126), 707, twill=7.0, strength=0.045, sweep=0.03))
    _put(arr, REGIONS['leather'], _cloth(256, 192, (150, 104, 70), 709, twill=0.0, sweep=0.08))
    _put(arr, REGIONS['shoe'], _cloth(256, 128, (240, 236, 226), 711, twill=0.0, sweep=0.05))
    _put(arr, REGIONS['sole'], _cloth(256, 64, (48, 92, 98), 713, twill=0.0, tread=0.05))
    _put(arr, REGIONS['skin'], _skin_tex(REGIONS['skin'], NURSE_LOOK['skin'], 715))
    hair = _cloth(256, 256, (186, 84, 34), 717, twill=0.0, sweep=0.12)
    yy, xx = np.mgrid[0:256, 0:256].astype(np.float32)
    strand = 0.5 + 0.5 * np.sin(xx * (2 * math.pi / 8.0) + 3.0 * np.sin(yy * 0.03))
    hair = hair * (0.86 + 0.26 * strand[..., None]) + np.array((232, 136, 66), np.float32)[None, None, :] * (0.22 * strand[..., None] ** 2)
    _put(arr, REGIONS['hair'], hair)
    bx0, by0, bx1, by1 = BROW_RECT
    arr[by0:by1, bx0:bx1] = (34, 20, 14)
    _put(arr, REGIONS['metal'], _cloth(256, 64, (158, 162, 168), 719, twill=0.0, sweep=0.06))
    # frame sub-rect: red for the cap cross
    fx = FRAME_RECT[0] - REGIONS['metal'][0]
    arr[REGIONS['metal'][1]:REGIONS['metal'][3], REGIONS['metal'][0] + fx:REGIONS['metal'][2]] = (206, 46, 44)
    _paint_nurse_badge(arr)
    _put(arr, FACE_RECT, np.asarray(paint_face_decal(NURSE_LOOK, 512, 3)).astype(np.float32))
    for name in ('hoodie', 'denim', 'leather', 'shoe', 'sole', 'rib', 'metal', 'tank', 'skin'):
        rx0, ry0, rx1, ry1 = REGIONS[name]
        if rx0 >= 4:
            arr[ry0:ry1, rx0 - 4:rx0] = arr[ry0:ry1, rx0:rx0 + 4]
    narr = np.array(normal).copy()
    narr[0:512, 0:512] = (128, 128, 255)
    return Image.fromarray(arr), Image.fromarray(narr)


PHASE3_BUILDERS = {
    'jungle-jinx': lambda m, cfg: build_jungle_jinx_p3(m, cfg),
    'midnight-mercy': lambda m, cfg: build_midnight_mercy_p3(m, cfg),
    'crash-nurse': lambda m, cfg: build_crash_nurse_p3(m, cfg),
}
PHASE3_PAINTERS = {
    'jungle-jinx': paint_jinx_atlas,
    'midnight-mercy': paint_mercy_atlas,
    'crash-nurse': paint_nurse_atlas,
}
PHASE3_SOURCES = {
    'jungle-jinx': 'OUCH Phase 03 Jungle Jinx rebuild: custom Phase 03 anatomy, layered leaf skirt, woven belt and fold map on the OUCH 11-body rig plus helper bones',
    'midnight-mercy': 'OUCH Phase 03 Midnight Mercy rebuild: custom Phase 03 tall anatomy, open ink coat with satin lapels and helper-driven tails, long dark hair and wristwatch on the OUCH 11-body rig plus helper bones',
    'crash-nurse': 'OUCH Phase 03 Crash Nurse rebuild: custom Phase 03 anatomy, fitted ivory wrap tunic with coral piping and pulse badge, gloves, rounded shoes, clipboard and pen on the OUCH 11-body rig plus helper bones',
}
