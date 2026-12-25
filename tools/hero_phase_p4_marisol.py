"""Phase 04: Marisol Vega, Latina commercial stunt driver (Legendary, 48,000).

Custom geometry on the OUCH 11-body rig plus helper bones (wrists, fingers,
foot, shades, lock, wave1, wave2).  Built in the Phase 03 anatomy core so the
canvas, region map and face decal painter are shared; the body tables, face,
hair, outfit, heels and atlas are her own.
"""
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from hero_mesh import HEAD, TORSO, ARM_UL, ARM_UR, ARM_LL, ARM_LR, blend
from hero_v2_atlas import uv, uv_frame, uv_brow, REGIONS, BROW_RECT, FRAME_RECT, W, H
from hero_v2_parts import ellipsoid_custom, tube, box, w_torso_y, w_leg_y, w_arm_y, w_neck_y, smooth, clamp
from hero_phase_p2_viper import _se, _cloth, loft_fb, loft_z, _ring, FACE_RECT
from hero_phase_p3_women import (
    Body, _shell, _interp_any, _interp_leg, _blend2, w_skirt, w_arm_pt, add_head_p3,
    add_arm_p3, add_hand_p3, add_leg_p3, shell_loft, paint_face_decal, _skin_tex, _put,
    uv_rect, _arm_r_at,
)

# ------------------------------------------------------------------ body
MARISOL_TORSO = [
    (0.070, 0.176, 0.100, 0.108, 0.000),
    (0.100, 0.173, 0.097, 0.103, 0.000),
    (0.126, 0.160, 0.090, 0.096, 0.001),
    (0.148, 0.134, 0.086, 0.089, 0.001),
    (0.170, 0.110, 0.084, 0.086, 0.001),
    (0.215, 0.116, 0.086, 0.087, 0.002),
    (0.270, 0.133, 0.095, 0.095, 0.004),
    (0.320, 0.149, 0.107, 0.099, 0.007),
    (0.365, 0.158, 0.114, 0.100, 0.010),
    (0.410, 0.153, 0.100, 0.094, 0.004),
    (0.442, 0.156, 0.088, 0.086, 0.000),
    (0.466, 0.128, 0.078, 0.078, -0.004),
    (0.480, 0.088, 0.068, 0.068, -0.006),
    (0.493, 0.058, 0.062, 0.064, -0.008),
]
MARISOL_HEAD = [
    (0.604, 0.018, 0.030, 0.026, 0.048),
    (0.612, 0.033, 0.046, 0.038, 0.038),
    (0.624, 0.047, 0.060, 0.050, 0.027),
    (0.638, 0.059, 0.070, 0.062, 0.016),
    (0.650, 0.069, 0.080, 0.072, 0.008),
    (0.672, 0.078, 0.085, 0.083, 0.003),
    (0.696, 0.082, 0.086, 0.092, 0.001),
    (0.720, 0.081, 0.083, 0.099, -0.002),
    (0.745, 0.077, 0.079, 0.101, -0.004),
    (0.775, 0.070, 0.071, 0.095, -0.006),
    (0.805, 0.055, 0.055, 0.081, -0.008),
    (0.827, 0.031, 0.031, 0.050, -0.008),
    (0.835, 0.008, 0.008, 0.012, -0.008),
]
MARISOL = Body(MARISOL_TORSO, MARISOL_HEAD, arm_cx=0.241, arm_r=0.93, leg_cx=0.103, leg_r=1.00,
               hand_cx=0.241, hand_s=0.98, face_push=(1.05, 1.0, 1.02), neck=(1.0, 1.0))
MARISOL_HAIRLINE = [(0, 0.760), (16, 0.766), (34, 0.756), (52, 0.730), (70, 0.706), (90, 0.692),
                    (116, 0.676), (146, 0.654), (180, 0.640)]

MARISOL_LOOK = {
    'skin': (198, 134, 92),
    'eye': dict(ey=0.7035, ex=0.0316, w=0.0131, h_up=0.0052, h_lo=0.0036, hood=0.0002, gaze=0.0004, gaze_y=0.0002,
                sclera=(246, 240, 230), iris=((20, 11, 6), (84, 48, 22), (150, 96, 46)), ir=0.0062),
    'liner': dict(line=(26, 14, 10), a=252, thick=0.0024, wing=0.0036, lift=0.0052, flick=0.0026,
                  crease=(132, 80, 52), crease_a=110, lower=(62, 34, 22), lower_a=135, lash_a=225),
    'brow': dict(sides=[
        (-1.0, 0.0122, 0.0560, 0.0050, 0.7246, -0.0012, 0.0048, (44, 27, 17), 238),
        (1.0, 0.0122, 0.0560, 0.0050, 0.7246, -0.0012, 0.0048, (44, 27, 17), 238)]),
    'nose_w': 1.04,
    'lips': dict(w=0.0242, y0=0.6540, lift=0.0040, smirk=0.0032, up=0.0052, dip=0.0014, low=0.0082, peak=0.34,
                 top=(176, 34, 40), mid=(214, 62, 58), bot=(188, 42, 46), line=(84, 20, 24)),
    'blush': ((212, 108, 80), 68),
    'contour': ((122, 72, 42), 82),
    'freckles': None,
    'mark': (0.034, 0.668, (88, 44, 28)),
    'lash3d': dict(ey=0.7035, edge=[(-0.0126, -0.0008, 0.0017), (-0.0068, 0.0038, 0.0020), (0.0010, 0.0049, 0.0021),
                                     (0.0078, 0.0039, 0.0020), (0.0128, 0.0021, 0.0018), (0.0170, 0.0044, 0.0006)]),
}


def _m_hairline_y(a_deg):
    a = abs((a_deg + 180.0) % 360.0 - 180.0)
    tab = MARISOL_HAIRLINE
    for i in range(len(tab) - 1):
        d0, y0 = tab[i]
        d1, y1 = tab[i + 1]
        if d0 <= a <= d1:
            t = (a - d0) / (d1 - d0)
            t = t * t * (3 - 2 * t)
            return y0 + (y1 - y0) * t
    return tab[-1][1]


def add_marisol_hair(m, B):
    """Opaque espresso scalp cap, broad overlapping waves over her left shoulder
    and a separate face-framing lock.  Roots are locked to the head."""
    w = [(HEAD, 1.0)]
    seg = 26
    rows = []
    for j in range(10):
        t = j / 9.0
        row = []
        for i in range(seg):
            a_deg = 360.0 * i / seg
            yh = _m_hairline_y(a_deg)
            y = yh + (0.838 - yh) * (t ** 0.85)
            a = 2 * math.pi * i / seg
            # side part on her right: extra lift across the top toward her left
            part = 0.010 * math.sin(math.pi * min(1.0, t * 1.12)) * (0.72 + 0.28 * math.cos(a - 0.55))
            off = 0.0090 * (1.0 - 0.42 * t) + max(0.0, part)
            p = B.head_surface(a, y, off)
            row.append(m.add_vert(p, uv('hair', 0.5 + 0.42 * math.sin(a), 0.10 + 0.74 * t), w))
        rows.append(row)
    for j in range(len(rows) - 1):
        lo, hi = rows[j], rows[j + 1]
        for i in range(seg):
            k = (i + 1) % seg
            m.add_quad(lo[i], lo[k], hi[k], hi[i])
    c = m.add_vert((0.0, 0.846, -0.008), uv('hair', 0.5, 0.92), w)
    for i in range(seg):
        k = (i + 1) % seg
        m.add_face(c, rows[-1][i], rows[-1][k])

    def ribbon(pts, rads, tag=None, uv_v=(0.10, 0.90), blend_from=0.62, blend_span=0.10):
        v0 = len(m.pos)
        n = len(pts)
        tube(m, pts, rads, 'hair', w, seg=8, cap=True,
             uv_fn=lambda t, a: uv('hair', 0.08 + 0.84 * ((a + 1) % 1), uv_v[0] + (uv_v[1] - uv_v[0]) * t))
        v1 = len(m.pos)
        if tag is None:
            return
        for i in range(v0, v1):
            y = m.pos[i][1]
            wy1 = clamp((blend_from - y) / max(1e-5, blend_span), 0.0, 1.0) if tag != 'lock' else None
            if tag == 'lock':
                wl = clamp((0.800 - y) / 0.070, 0.0, 1.0)
                m.tag(i, i + 1, 'lock', 0.10 + 0.90 * wl)
            else:
                m.tag(i, i + 1, 'wave1', wy1)
                wy2 = clamp((0.300 - y) / 0.095, 0.0, 1.0)
                if wy2 > 0:
                    m.tag(i, i + 1, 'wave2', wy2)

    # front sweep over her left shoulder down to the waist
    ribbon([(0.018, 0.838, 0.040), (0.060, 0.808, 0.048), (0.090, 0.748, 0.054), (0.102, 0.660, 0.062),
            (0.106, 0.566, 0.082), (0.114, 0.492, 0.088), (0.124, 0.418, 0.108), (0.116, 0.344, 0.120),
            (0.102, 0.268, 0.118), (0.094, 0.204, 0.108), (0.098, 0.152, 0.094)],
           [0.017, 0.022, 0.025, 0.027, 0.027, 0.027, 0.025, 0.022, 0.018, 0.013, 0.007], tag='wave', uv_v=(0.08, 0.97))
    # second wave just outboard, overlapping the first
    ribbon([(0.036, 0.830, 0.012), (0.078, 0.786, 0.020), (0.104, 0.712, 0.030), (0.116, 0.624, 0.048),
            (0.126, 0.540, 0.066), (0.138, 0.462, 0.066), (0.146, 0.386, 0.080), (0.136, 0.306, 0.088),
            (0.124, 0.236, 0.080), (0.128, 0.184, 0.066)],
           [0.016, 0.021, 0.024, 0.026, 0.026, 0.025, 0.023, 0.020, 0.015, 0.007], tag='wave', uv_v=(0.30, 0.92))
    # back fall behind the left shoulder
    ribbon([(0.010, 0.830, -0.040), (0.052, 0.794, -0.062), (0.080, 0.710, -0.074), (0.088, 0.610, -0.080),
            (0.086, 0.508, -0.086), (0.090, 0.404, -0.086), (0.086, 0.314, -0.078), (0.080, 0.244, -0.066)],
           [0.018, 0.024, 0.026, 0.026, 0.025, 0.022, 0.017, 0.008], tag='wave', uv_v=(0.45, 0.95))
    # short wave tucked behind her right ear
    ribbon([(-0.048, 0.812, 0.020), (-0.078, 0.756, 0.008), (-0.086, 0.690, -0.012), (-0.080, 0.628, -0.034),
            (-0.072, 0.588, -0.040)],
           [0.014, 0.019, 0.020, 0.016, 0.007], tag=None, uv_v=(0.50, 0.85))
    # the face-framing lock (helper 'lock'): her right temple, hangs to the collar
    ribbon([(-0.022, 0.840, 0.034), (-0.052, 0.802, 0.046), (-0.070, 0.750, 0.052), (-0.078, 0.692, 0.056),
            (-0.076, 0.634, 0.060), (-0.070, 0.586, 0.062), (-0.064, 0.556, 0.060)],
           [0.010, 0.015, 0.017, 0.016, 0.014, 0.010, 0.005], tag='lock', uv_v=(0.14, 0.70))


def add_marisol_shades(m, B):
    """Gold-framed sunglasses resting on her crown (one anchored helper 'shades')."""
    w = [(HEAD, 1.0)]
    v0 = len(m.pos)
    zf = 0.060
    yb = 0.858
    for s in (1, -1):
        cxl = s * 0.0315
        # lens: slightly curved quad grid in the 'eyes' region (dark lens, glint streak)
        lg = []
        for j in range(3):
            v = j / 2.0
            row = []
            for i in range(5):
                u = i / 4.0
                x = cxl + (u - 0.5) * 0.046
                y = yb + (0.5 - v) * 0.032 - 0.004 * (u - 0.5) * s
                z = zf + 0.010 - 0.005 * ((u - 0.5) * 2) ** 2 - 0.004 * ((v - 0.5) * 2) ** 2
                row.append(m.add_vert((x, y, z), uv('eyes', 0.04 + 0.92 * u, 0.94 - 0.90 * v), w))
            lg.append(row)
        for j in range(2):
            for i in range(4):
                m.add_quad(lg[j][i], lg[j][i + 1], lg[j + 1][i + 1], lg[j + 1][i])
        # gold rim around the lens
        rim = [(cxl - 0.026, yb + 0.018, zf + 0.005), (cxl - 0.024, yb + 0.026, zf + 0.007), (cxl, yb + 0.028, zf + 0.011),
               (cxl + 0.024, yb + 0.026, zf + 0.007), (cxl + 0.026, yb + 0.018, zf + 0.005),
               (cxl + 0.024, yb - 0.014, zf + 0.008), (cxl, yb - 0.017, zf + 0.011),
               (cxl - 0.024, yb - 0.014, zf + 0.008), (cxl - 0.026, yb + 0.018, zf + 0.005)]
        tube(m, rim, [0.0034] * len(rim), 'metal', w, seg=6, cap=False)
        # temple arm back to the crown side
        arm = [(cxl + s * 0.026, yb + 0.020, zf + 0.002), (s * 0.070, yb + 0.014, 0.030),
               (s * 0.078, yb + 0.004, -0.010), (s * 0.072, yb - 0.006, -0.044)]
        tube(m, arm, [0.0032, 0.0030, 0.0030, 0.0028], 'metal', w, seg=6, cap=True)
    tube(m, [(-0.006, yb + 0.010, zf + 0.007), (0.0, yb + 0.014, zf + 0.009), (0.006, yb + 0.010, zf + 0.007)],
         [0.0030, 0.0032, 0.0030], 'metal', w, seg=6, cap=True)
    m.tag(v0, len(m.pos), 'shades', 1.0)
    # gold hoops at the ears (head locked)
    for s in (1, -1):
        hx = s * 0.0815
        pts = [(hx, 0.672 + 0.0135 * math.cos(2 * math.pi * i / 12), -0.002 + 0.0135 * math.sin(2 * math.pi * i / 12) * 0.7) for i in range(12)]
        tube(m, pts, [0.0026] * 12, 'metal', w, seg=5, closed=True, cap=False,
             uv_fn=lambda t, a: uv('metal', 0.08 + 0.30 * t, 0.25 + 0.5 * ((a + 1) % 1)))


def add_marisol_body(m, B):
    # bare torso core: skin shows at the shoulders, midriff and back cut-out
    rows = [(0.060, 0.002, 0.002, 0.002), (0.120, 0.002, 0.002, 0.002), (0.180, 0.002, 0.002, 0.002),
            (0.240, 0.002, 0.002, 0.002), (0.300, 0.003, 0.003, 0.003), (0.360, 0.003, 0.003, 0.003),
            (0.410, 0.003, 0.003, 0.003), (0.442, 0.002, 0.002, 0.002), (0.466, 0.001, 0.001, 0.001),
            (0.482, 0.0, 0.0, 0.0), (0.493, 0.0, 0.0, 0.0)]
    shell_loft(m, B, rows, 24, 'skin', cap_top=True)

    # ---- cherry glossy halter crop top with a plunging V front
    seg = 26
    hem = 0.246
    vpoint = 0.332
    top = 0.414
    trows = [(0.246, 0.0060, 0.00), (0.262, 0.0062, 0.00), (0.282, 0.0064, 0.00), (0.300, 0.0066, 0.00),
             (0.316, 0.0070, 0.00), (0.332, 0.0076, 0.00), (0.346, 0.0078, 0.16), (0.360, 0.0080, 0.34),
             (0.374, 0.0078, 0.56), (0.388, 0.0074, 0.80), (0.400, 0.0068, 1.00), (0.408, 0.0058, 1.14),
             (0.414, 0.0046, 1.22)]
    idx = []
    for j, (y, off, g) in enumerate(trows):
        r = _shell(B, y, off, off, off * 0.9, w_torso_y(y))
        a0, a1 = g, 2 * math.pi - g
        n = seg
        ids = []
        for i in range(n + 1):
            u = i / float(n)
            a = a0 + (a1 - a0) * u
            sa, ca = _se(math.sin(a), 0.92), _se(math.cos(a), 0.92)
            rz = r['rz'] if ca >= 0 else r['rzb']
            ids.append(m.add_vert((r['cx'] + r['rx'] * sa, y, r['cz'] + rz * ca),
                                  uv('hoodie', 0.06 + 0.88 * u, 0.06 + 0.88 * (j / (len(trows) - 1.0))), r['w']))
        idx.append(ids)
    for j in range(len(idx) - 1):
        for i in range(seg):
            m.add_quad(idx[j][i], idx[j][i + 1], idx[j + 1][i + 1], idx[j + 1][i])
    # halter straps: from the two V edges up and behind the neck
    wt = w_torso_y(0.42)
    for s in (1, -1):
        a_edge = 1.22
        p0 = B.torso_point(0.410, s * a_edge, 0.008)
        path = [p0, (s * 0.060, 0.438, 0.060), (s * 0.048, 0.470, 0.022),
                (s * 0.036, 0.500, -0.016), (s * 0.016, 0.512, -0.044)]
        tube(m, path, [0.0115, 0.0115, 0.0110, 0.0100, 0.0090], 'hoodie', [(TORSO, 0.6), (HEAD, 0.0)] if False else wt,
             seg=8, cap=True)
    # gold centre zip from the V point to the hem + pull tab
    zp = [(B.torso_point(y, 0.0, 0.0105)) for y in (0.334, 0.318, 0.298, 0.278, 0.260, 0.247)]
    tube(m, zp, [0.0042] * len(zp), 'metal', wt, seg=6, cap=True)
    box(m, (0.0, 0.258, zp[-2][2] + 0.010), (0.012, 0.022, 0.006), 'metal', wt)
    # cream racing stripes: two on the front flanks of the crop
    for s in (1, -1):
        sp = [B.torso_point(y, s * 0.50, 0.0115) for y in (0.248, 0.268, 0.290, 0.312, 0.334, 0.356, 0.378, 0.398)]
        tube(m, sp, [0.0048] * len(sp), 'rib', wt, seg=6, cap=True)
    # halter neck band at the back
    nb = [(0.056 * _se(math.sin(2 * math.pi * i / 12), 0.9), 0.506, -0.030 + 0.040 * _se(math.cos(2 * math.pi * i / 12), 0.9)) for i in range(12)]
    tube(m, nb, [0.0090] * 12, 'hoodie', w_neck_y(0.506), seg=7, closed=True, cap=False)

    # ---- fitted high-rise short racing shorts
    shell_loft(m, B, [(0.048, 0.0036, 0.0036, 0.0036), (0.066, 0.0044, 0.0044, 0.0044), (0.086, 0.0050, 0.0050, 0.0050),
                      (0.102, 0.0056, 0.0056, 0.0056), (0.114, 0.0064, 0.0064, 0.0064), (0.128, 0.0070, 0.0070, 0.0070),
                      (0.142, 0.0070, 0.0070, 0.0070), (0.160, 0.0064, 0.0064, 0.0064), (0.180, 0.0060, 0.0060, 0.0060)], 24, 'denim')
    wb = [B.torso_point(0.180, 2 * math.pi * i / 26, 0.0082) for i in range(26)]
    tube(m, wb, [0.0052] * 26, 'rib', w_skirt(0.18), seg=6, closed=True, cap=False)
    for side in (1, -1):
        cx = side * B.leg_cx
        lseg = 16
        lidx = []
        for (y, off) in ((0.104, 0.0004), (0.086, 0.0016), (0.060, 0.0030), (0.010, 0.0034), (-0.050, 0.0036), (-0.108, 0.0044),
                         (-0.148, 0.0054), (-0.172, 0.0062), (-0.186, 0.0092), (-0.196, 0.0072)):
            rr = _interp_leg(y) * B.leg_r + off
            wv = w_leg_y(y, side)
            ids = []
            for i in range(lseg):
                u = i / lseg
                a = 2 * math.pi * u
                ids.append(m.add_vert((cx + rr * _se(math.sin(a), 0.95), y, -0.004 + rr * 0.96 * _se(math.cos(a), 0.96)),
                                      uv('denim', u, 0.10 + 0.8 * ((0.090 - y) / 0.286)), wv))
            lidx.append(ids)
        for j in range(len(lidx) - 1):
            lo, hi = lidx[j], lidx[j + 1]
            for i in range(lseg):
                k = (i + 1) % lseg
                m.add_quad(lo[i], lo[k], hi[k], hi[i])
        y = -0.188
        rr = _interp_leg(y) * B.leg_r + 0.0102
        pts = [(cx + rr * _se(math.sin(2 * math.pi * i / 16), 0.95), y, -0.004 + rr * 0.96 * _se(math.cos(2 * math.pi * i / 16), 0.96)) for i in range(16)]
        tube(m, pts, [0.0034] * 16, 'rib', w_leg_y(y, side), seg=5, closed=True, cap=False)

    # ---- single checker panel on her left hip
    pseg = 4
    pg = []
    for j in range(pseg + 1):
        v = j / float(pseg)
        y = 0.058 + 0.078 * v
        row = []
        for i in range(pseg + 1):
            u = i / float(pseg)
            a = 0.72 + 0.42 * u
            p = B.torso_point(y, a, 0.0125)
            row.append(m.add_vert(p, uv_frame(0.04 + 0.92 * u, 0.96 - 0.92 * v), w_skirt(y)))
        pg.append(row)
    for j in range(pseg):
        for i in range(pseg):
            m.add_quad(pg[j][i], pg[j][i + 1], pg[j + 1][i + 1], pg[j + 1][i])
    # gold trim around the checker panel
    rim = [B.torso_point(0.058, 0.72 + 0.42 * (i / 4.0), 0.0132) for i in range(5)] + \
          [B.torso_point(0.058 + 0.078 * (i / 4.0), 1.14, 0.0132) for i in range(1, 5)] + \
          [B.torso_point(0.136, 1.14 - 0.42 * (i / 4.0), 0.0132) for i in range(1, 5)] + \
          [B.torso_point(0.136 - 0.078 * (i / 4.0), 0.72, 0.0132) for i in range(1, 5)]
    tube(m, rim, [0.0028] * len(rim), 'metal', w_skirt(0.10), seg=5, closed=True, cap=False)


def add_marisol_heels(m, B, side):
    """Bare inclined foot inside a red open-toe strappy high heel: modelled toe
    box, sole, arch, gold ankle clasp and a slim heel with a planted tip."""
    cx = side * B.leg_cx
    wf = w_leg_y(-0.905, side)
    # bare foot lofted from heel to toes, descending along z (the incline)
    foot = [
        (-0.058, cx, -0.848, 0.026, 0.040),
        (-0.040, cx, -0.852, 0.031, 0.040),
        (-0.010, cx, -0.866, 0.034, 0.034),
        (0.022, cx, -0.884, 0.035, 0.027),
        (0.058, cx, -0.897, 0.036, 0.022),
        (0.096, cx, -0.909, 0.038, 0.017),
        (0.132, cx, -0.916, 0.037, 0.013),
        (0.164, cx, -0.919, 0.033, 0.010),
        (0.186, cx, -0.920, 0.022, 0.007),
    ]
    loft_z(m, foot, 'skin', wf, seg=16, superellipse=0.86, cap_end=True, u0=0.10, u1=0.90, v0=0.08, v1=0.92)
    # forefoot sole plate under the ball and toes
    sole_f = [
        (0.036, cx, -0.933, 0.036, 0.007),
        (0.070, cx, -0.940, 0.040, 0.008),
        (0.108, cx, -0.947, 0.041, 0.009),
        (0.146, cx, -0.951, 0.039, 0.008),
        (0.176, cx, -0.952, 0.031, 0.007),
        (0.192, cx, -0.953, 0.018, 0.005),
    ]
    loft_z(m, sole_f, 'shoe', wf, seg=14, superellipse=0.80, cap_end=True, u0=0.06, u1=0.94, v0=0.10, v1=0.90)
    # heel cup sole under the back of the foot
    sole_b = [
        (-0.074, cx, -0.910, 0.026, 0.008),
        (-0.052, cx, -0.914, 0.032, 0.009),
        (-0.026, cx, -0.918, 0.034, 0.008),
    ]
    loft_z(m, sole_b, 'shoe', wf, seg=12, superellipse=0.82, cap_end=True, u0=0.06, u1=0.94, v0=0.10, v1=0.90)
    # slim stiletto heel with a gold tip
    hp = [(cx, -0.906, -0.054), (cx, -0.918, -0.055), (cx, -0.940, -0.057), (cx, -0.954, -0.059)]
    tube(m, hp, [0.016, 0.0125, 0.0088, 0.0068], 'shoe', wf, seg=8, cap=True)
    tube(m, [(cx, -0.953, -0.059), (cx, -0.9578, -0.059)], [0.0072, 0.0058], 'metal', wf, seg=8, cap=True,
         uv_fn=lambda t, a: uv('metal', 0.10 + 0.25 * t, 0.25 + 0.4 * ((a + 1) % 1)))
    # red straps: toe box, instep and arch, each arcing over the bare foot
    def strap(z, yc, rx, ry, rr=0.0062, rad=0.0070):
        pts = []
        n = 7
        for k in range(n):
            t = k / (n - 1.0)
            ang = math.pi * t
            pts.append((cx + rx * math.cos(ang) * (1 if k not in (0,) else 1), yc + ry * math.sin(ang) * 0.9 + 0.0, z + 0.004 * math.sin(ang)))
        tube(m, pts, [rad] * n, 'hoodie', wf, seg=7, cap=True)
    strap(0.150, -0.930, 0.041, 0.027, rad=0.0082)   # toe box strap
    strap(0.092, -0.925, 0.042, 0.033, rad=0.0068)   # instep
    strap(0.030, -0.920, 0.040, 0.050, rad=0.0064)   # arch
    # gold ankle strap and clasp
    ring = [(cx + 0.047 * _se(math.sin(2 * math.pi * i / 14), 0.92), -0.836, -0.004 + 0.046 * _se(math.cos(2 * math.pi * i / 14), 0.92)) for i in range(14)]
    tube(m, ring, [0.0068] * 14, 'metal', wf, seg=6, closed=True, cap=False,
         uv_fn=lambda t, a: uv('metal', 0.10 + 0.28 * t, 0.25 + 0.5 * ((a + 1) % 1)))
    box(m, (cx + side * 0.050, -0.836, 0.010), (0.010, 0.021, 0.024), 'tank', wf)
    ellipsoid_custom(m, (cx + side * 0.053, -0.836, 0.010), (0.005, 0.009, 0.011), 'tank', wf, lat_seg=4, lon_seg=8)


def add_marisol_legs(m, B, side):
    add_leg_p3(m, B, side, 'skin', y_top=0.030, y_bot=-0.842)
    add_marisol_heels(m, B, side)


def build_marisol_vega_p4(m, cfg):
    B = MARISOL
    add_head_p3(m, B, MARISOL_LOOK)
    add_marisol_hair(m, B)
    add_marisol_shades(m, B)
    add_marisol_body(m, B)
    for side in (1, -1):
        add_arm_p3(m, B, side, 'skin')
        add_hand_p3(m, side, cx=side * B.hand_cx, region='skin', hs=B.hand_s, curl_add=0.05)
        add_marisol_legs(m, B, side)


# ------------------------------------------------------------------ atlas
def _gloss_cloth(w, h, rgb, seed, streak=0.16, fade=0.10, stripe_col=None):
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    rng = np.random.RandomState(seed)
    base = np.array(rgb, np.float32)[None, None, :] * np.ones((h, w, 1), np.float32)
    v = yy / max(1.0, h - 1.0)
    u = xx / max(1.0, w - 1.0)
    sheen = np.sin((u * 2.2 + v * 1.2) * math.pi + 0.7)
    hi = np.clip(sheen, 0, 1) ** 6
    base = base * (1.0 + streak * hi[..., None]) + np.array((120, 30, 30), np.float32)[None, None, :] * (fade * hi[..., None])
    base *= (0.92 + 0.10 * np.sin(v * 2.0 * math.pi + 0.4))[..., None]
    grain = rng.normal(0.0, 2.2, (h, w, 1))
    return np.clip(base + grain, 0, 255).astype(np.float32)


def paint_marisol_atlas(base, normal, defn=None):
    arr = np.array(base).copy()
    _put(arr, REGIONS['hoodie'], _gloss_cloth(256, 256, (194, 26, 38), 801, streak=0.22, fade=0.14))
    _put(arr, REGIONS['denim'], _gloss_cloth(256, 256, (168, 18, 32), 803, streak=0.12, fade=0.08))
    _put(arr, REGIONS['tank'], _cloth(256, 256, (216, 168, 72), 805, twill=0.0, sweep=0.05))
    _put(arr, REGIONS['rib'], _cloth(256, 64, (246, 236, 212), 807, twill=0.0, rib=0.03))
    _put(arr, REGIONS['leather'], _cloth(256, 192, (150, 16, 28), 809, twill=0.0, sweep=0.06))
    _put(arr, REGIONS['shoe'], _gloss_cloth(256, 128, (204, 30, 42), 811, streak=0.16, fade=0.10))
    _put(arr, REGIONS['sole'], _cloth(256, 64, (62, 26, 26), 813, twill=0.0, tread=0.04))
    _put(arr, REGIONS['skin'], _skin_tex(REGIONS['skin'], MARISOL_LOOK['skin'], 815))
    # gold metal with the checker sub-rect for the hip panel
    metal = _cloth(256, 64, (216, 172, 78), 817, twill=0.0, sweep=0.06)
    _put(arr, REGIONS['metal'], metal)
    fx = FRAME_RECT[0] - REGIONS['metal'][0]
    cw = FRAME_RECT[2] - FRAME_RECT[0]
    ch = FRAME_RECT[3] - FRAME_RECT[1]
    chk = np.zeros((ch, cw, 3), np.float32)
    cell = 8
    for j in range(ch):
        for i in range(cw):
            on = ((i // cell) + (j // cell)) % 2 == 0
            chk[j, i] = (240, 236, 228) if on else (22, 20, 24)
    arr[FRAME_RECT[1]:FRAME_RECT[3], FRAME_RECT[0]:FRAME_RECT[2]] = chk
    # hair: espresso with warm highlight strands
    hair = _cloth(256, 256, (54, 30, 18), 819, twill=0.0, sweep=0.10)
    yy, xx = np.mgrid[0:256, 0:256].astype(np.float32)
    strand = 0.5 + 0.5 * np.sin(xx * (2 * math.pi / 9.0) + 2.6 * np.sin(yy * 0.028 + 0.4))
    hair = hair * (0.84 + 0.30 * strand[..., None]) + np.array((122, 70, 38), np.float32)[None, None, :] * (0.30 * strand[..., None] ** 2)
    _put(arr, REGIONS['hair'], hair)
    # lens: dark glossy with a diagonal glint streak
    lens = np.zeros((64, 64, 3), np.float32)
    ly, lx = np.mgrid[0:64, 0:64].astype(np.float32)
    lens[:] = (30, 16, 20)
    band = np.exp(-(((lx + ly * 0.7) - 58) / 6.0) ** 2)
    lens += band[..., None] * np.array((205, 190, 200), np.float32)[None, None, :]
    band2 = np.exp(-(((lx + ly * 0.7) - 76) / 2.4) ** 2)
    lens += band2[..., None] * np.array((150, 140, 150), np.float32)[None, None, :]
    _put(arr, REGIONS['eyes'], np.clip(lens, 0, 255))
    bx0, by0, bx1, by1 = BROW_RECT
    arr[by0:by1, bx0:bx1] = (28, 16, 11)
    _put(arr, FACE_RECT, np.asarray(paint_face_decal(MARISOL_LOOK, 512, 3)).astype(np.float32))
    for name in ('hoodie', 'denim', 'leather', 'shoe', 'sole', 'rib', 'metal', 'tank', 'skin'):
        rx0, ry0, rx1, ry1 = REGIONS[name]
        if rx0 >= 4:
            arr[ry0:ry1, rx0 - 4:rx0] = arr[ry0:ry1, rx0:rx0 + 4]
    narr = np.array(normal).copy()
    narr[0:512, 0:512] = (128, 128, 255)
    return Image.fromarray(arr), Image.fromarray(narr)
