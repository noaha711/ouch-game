"""Phase 06: Simone Sparks, professional arena cheer captain (Rare, 21,600).

Original custom geometry on the OUCH 11-body rig plus visual helper bones
(pomR, pomL, pony, ponyTip, wrists, fingers, feet).  Built on the shared Phase 03
anatomy core; her athletic body tables, deep brown skin, competitive grin,
high springy ponytail of defined curls with an orange metallic cuff, turquoise
cropped performance shell with an ivory and tangerine V front and back, bare
midriff, pleated turquoise skort over compression shorts, colour-block wrist
cuffs, white high-top court sneakers and two ribbon poms (orange right, teal
left) with modelled handles are her own.
"""
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from hero_mesh import HEAD, TORSO, PELVIS, THIGH_L, THIGH_R, ARM_UL, ARM_UR, ARM_LL, ARM_LR, blend
from hero_v2_atlas import uv, uv_brow, REGIONS, BROW_RECT, FRAME_RECT, W, H
from hero_v2_parts import ellipsoid_custom, tube, box, w_torso_y, w_leg_y, w_arm_y, w_shoulder, w_neck_y, smooth, clamp
from hero_phase_p2_viper import _se, _cloth, loft_fb, loft_z, _ring, FACE_RECT, FACE_SPAN, FACE_TOP
from hero_phase_p3_women import (
    Body, _shell, _interp_any, _interp_leg, w_skirt, w_arm_pt, add_head_p3, add_arm_p3, add_hand_p3,
    add_leg_p3, shell_loft, paint_face_decal, _skin_tex, _put, uv_rect, ARM_R,
)

# ------------------------------------------------------------------ body
# Powerful athletic build: strong shoulders and back, defined waist, strong hips
# and thighs.  Slightly broader than Marisol/Vesper through the chest and arms.
SIMONE_TORSO = [
    (0.070, 0.180, 0.102, 0.110, 0.000),
    (0.100, 0.176, 0.099, 0.105, 0.000),
    (0.126, 0.161, 0.092, 0.098, 0.001),
    (0.148, 0.135, 0.087, 0.091, 0.001),
    (0.170, 0.111, 0.085, 0.087, 0.001),
    (0.215, 0.118, 0.088, 0.089, 0.002),
    (0.270, 0.136, 0.097, 0.097, 0.004),
    (0.320, 0.154, 0.110, 0.101, 0.007),
    (0.365, 0.162, 0.116, 0.102, 0.010),
    (0.410, 0.156, 0.101, 0.096, 0.004),
    (0.442, 0.158, 0.089, 0.088, 0.000),
    (0.466, 0.130, 0.079, 0.079, -0.004),
    (0.480, 0.088, 0.069, 0.069, -0.006),
    (0.493, 0.058, 0.062, 0.064, -0.008),
]
# Expressive cheekbones: a wider cheek band with a heart-shaped chin.
SIMONE_HEAD = [
    (0.602, 0.015, 0.027, 0.023, 0.050),
    (0.611, 0.030, 0.044, 0.036, 0.039),
    (0.623, 0.044, 0.059, 0.047, 0.027),
    (0.638, 0.060, 0.071, 0.060, 0.016),
    (0.653, 0.073, 0.083, 0.071, 0.008),
    (0.674, 0.086, 0.089, 0.085, 0.003),
    (0.698, 0.087, 0.089, 0.093, 0.001),
    (0.722, 0.082, 0.084, 0.100, -0.002),
    (0.747, 0.078, 0.080, 0.102, -0.004),
    (0.777, 0.071, 0.072, 0.095, -0.006),
    (0.806, 0.055, 0.055, 0.081, -0.008),
    (0.828, 0.031, 0.031, 0.050, -0.008),
    (0.836, 0.008, 0.008, 0.012, -0.008),
]
SIMONE = Body(SIMONE_TORSO, SIMONE_HEAD, arm_cx=0.243, arm_r=0.99, leg_cx=0.103, leg_r=1.02,
              hand_cx=0.243, hand_s=0.97, face_push=(1.05, 1.0, 1.02), neck=(0.97, 0.97))
SIMONE_HAIRLINE = [(0, 0.760), (16, 0.767), (36, 0.756), (60, 0.726), (88, 0.702),
                   (116, 0.676), (146, 0.652), (180, 0.642)]

SIMONE_LOOK = {
    'skin': (96, 60, 42),
    'eye': dict(ey=0.7062, ex=0.0316, w=0.0130, h_up=0.0050, h_lo=0.0034, hood=0.0004, gaze=0.0004, gaze_y=0.0002,
                sclera=(246, 238, 224), iris=((34, 18, 8), (122, 72, 28), (190, 128, 56)), ir=0.0060),
    'liner': dict(line=(20, 12, 10), a=252, thick=0.0030, wing=0.0052, lift=0.0068, flick=0.0028,
                  crease=(64, 40, 26), crease_a=112, lower=(40, 24, 16), lower_a=148, lash_a=228),
    'brow': dict(sides=[
        (-1.0, 0.0122, 0.0568, 0.0054, 0.7292, -0.0008, 0.0048, (34, 22, 14), 242),
        (1.0, 0.0122, 0.0568, 0.0054, 0.7292, -0.0008, 0.0048, (34, 22, 14), 242)]),
    'nose_w': 1.06,
    'lips': dict(w=0.0268, y0=0.6546, lift=0.0046, smirk=0.0005, up=0.0044, dip=0.0012, low=0.0096, peak=0.34,
                 top=(150, 36, 44), mid=(206, 62, 72), bot=(168, 44, 54), line=(74, 16, 22)),
    'blush': ((150, 78, 58), 56),
    'contour': ((58, 32, 20), 110),
    'jaw_line': ((60, 36, 24), 58),
    'freckles': None,
    'mark': (0.035, 0.648, (34, 20, 14)),
    # competitive open grin with a clean band of ivory teeth (painted on top of
    # the shared face decal)
    'grin': dict(top=0.6588, upper=0.0034, low=0.0088, w=0.0212, teeth=(244, 236, 218), depth=(58, 20, 26)),
}


def _s_hairline_y(a_deg):
    a = abs((a_deg + 180.0) % 360.0 - 180.0)
    tab = SIMONE_HAIRLINE
    for i in range(len(tab) - 1):
        d0, y0 = tab[i]
        d1, y1 = tab[i + 1]
        if d0 <= a <= d1:
            t = (a - d0) / (d1 - d0)
            t = t * t * (3 - 2 * t)
            return y0 + (y1 - y0) * t
    return tab[-1][1]


def _ell_loop_uv(region, u0=0.0, v0=0.0):
    # keep the whole patch inside its own atlas region so it can never wrap
    # into a neighbouring tile
    cu = max(0.0, min(u0, 0.04))
    cv = max(0.0, min(v0, 0.04))

    def fn(u, v):
        return uv(region, cu + 0.95 * u, cv + 0.95 * v)
    return fn


# ------------------------------------------------------------------ hair
def add_simone_hair(m, B):
    """Sculpted scalp curl cap, hairline curl lumps, two shaped temple tendrils
    and a high springy ponytail of defined curl clusters held by an orange
    metallic cuff.  The ponytail root ('pony') carries the upper puff; the
    lower cascade ('ponyTip') is a second helper so it can settle after landing."""
    w = [(HEAD, 1.0)]
    seg = 26
    rows = []
    for j in range(9):
        t = j / 8.0
        row = []
        for i in range(seg):
            a_deg = 360.0 * i / seg
            yh = _s_hairline_y(a_deg)
            y = yh + (0.850 - yh) * (t ** 0.85)
            a = 2 * math.pi * i / seg
            curl = 0.0026 * math.sin(6.0 * a + 9.0 * y) * math.sin(math.pi * min(1.0, t * 1.1))
            off = 0.0088 * (1.0 - 0.30 * t) + max(0.0, curl)
            p = B.head_surface(a, y, off)
            row.append(m.add_vert(p, uv('hair', 0.5 + 0.42 * math.sin(a), 0.08 + 0.78 * t), w))
        rows.append(row)
    for j in range(len(rows) - 1):
        lo, hi = rows[j], rows[j + 1]
        for i in range(seg):
            k = (i + 1) % seg
            m.add_quad(lo[i], lo[k], hi[k], hi[i])
    c = m.add_vert((0.0, 858 / 1000.0, -0.008), uv('hair', 0.5, 0.92), w)
    for i in range(seg):
        k = (i + 1) % seg
        m.add_face(c, rows[-1][i], rows[-1][k])

    # tiny sculpted curls sitting on the hairline all round, breaking the cap edge
    for a_deg in (0, 32, 68, 108, 150, -32, -68, -108, -150):
        a = math.radians(a_deg)
        yh = _s_hairline_y(a_deg)
        p = B.head_surface(a, yh + 0.014, 0.006)
        rr = 0.0125
        ellipsoid_custom(m, (p[0] * 1.02, p[1], p[2] * 1.02), (rr, rr * 0.95, rr), 'hair', w,
                         lat_seg=4, lon_seg=5, uv_fn=_ell_loop_uv('hair', (a_deg * 0.037) % 0.6, 0.15))

    # shaped side tendrils: two loose corkscrew curls framing the temples
    for side in (1, -1):
        pts, rads = [], []
        n = 9
        for k in range(n):
            t = k / (n - 1.0)
            y = 0.782 - 0.112 * t
            ang = 2 * math.pi * 1.6 * t
            cx = side * (0.097 + 0.006 * t + 0.006 * math.sin(ang))
            cz = 0.022 - 0.004 * t + 0.007 * math.cos(ang)
            pts.append((cx, y, cz))
            rads.append(0.0082 * (1.0 - 0.62 * t) + 0.0020)
        tube(m, pts, rads, 'hair', w, seg=5, cap=True, outward=(side * 0.5, 0.0, 0.6),
             uv_fn=lambda t, a: uv('hair', 0.15 + 0.3 * ((a + 1) % 1), 0.12 + 0.55 * t))

    # ---- high springy ponytail: root puff rises up and back from the crown, then
    # cascades; one smooth tapered mass with curl clusters breaking its outline
    tail_path = [
        (0.0, 0.860, -0.058), (0.0, 0.882, -0.080), (0.0, 0.892, -0.112), (0.0, 0.880, -0.148),
        (0.0, 0.850, -0.180), (0.0, 0.808, -0.202), (0.0, 0.756, -0.214), (0.0, 0.704, -0.218),
        (0.0, 0.652, -0.212), (0.0, 0.610, -0.196), (0.0, 0.582, -0.172),
    ]
    tail_rad = [0.036, 0.041, 0.043, 0.042, 0.039, 0.036, 0.034, 0.031, 0.027, 0.022, 0.014]
    v0 = len(m.pos)
    tube(m, tail_path[:6], tail_rad[:6], 'hair', w, seg=10, cap=True, uv_fn=lambda t, a: uv('hair', 0.08 + 0.5 * ((a + 1) % 1), 0.06 + 0.5 * t))
    m.tag(v0, len(m.pos), 'pony', 1.0)
    v0 = len(m.pos)
    tube(m, tail_path[5:], tail_rad[5:], 'hair', w, seg=10, cap=True, uv_fn=lambda t, a: uv('hair', 0.45 + 0.5 * ((a + 1) % 1), 0.5 + 0.44 * t))
    m.tag(v0, len(m.pos), 'ponyTip', 1.0)

    # defined curl clusters overlapping the tail: each sculpted ellipsoid lump
    # reads as a tight ringlet; upper clusters follow the root puff ('pony'),
    # lower ones the cascading tip ('ponyTip')
    clusters = [
        (-0.034, 0.894, -0.100, 0.030), (0.034, 0.894, -0.100, 0.030), (0.000, 0.898, -0.136, 0.031),
        (-0.038, 0.874, -0.130, 0.031), (0.038, 0.874, -0.130, 0.031), (0.000, 0.868, -0.174, 0.033),
        (-0.036, 0.842, -0.184, 0.031), (0.036, 0.842, -0.184, 0.031),
        (0.000, 0.810, -0.220, 0.032), (-0.030, 0.772, -0.226, 0.030), (0.030, 0.772, -0.226, 0.030),
        (0.000, 0.726, -0.236, 0.029), (-0.022, 0.684, -0.226, 0.026), (0.022, 0.684, -0.226, 0.026),
        (0.000, 0.648, -0.224, 0.023),
    ]
    for ci, (cx, cy, cz, rr) in enumerate(clusters):
        tag = 'pony' if cy >= 0.78 else 'ponyTip'
        v0 = len(m.pos)
        ellipsoid_custom(m, (cx, cy, cz), (rr * 1.05, rr * 0.98, rr * 1.05), 'hair', w,
                         lat_seg=5, lon_seg=7, uv_fn=_ell_loop_uv('hair', (ci * 0.13) % 0.6, (ci * 0.21) % 0.6))
        m.tag(v0, len(m.pos), tag, 1.0)

    # loose ringlet ends hanging from the cascade (ponyTip)
    for (sx, sy, sz, dx, dz) in [(-0.022, 0.648, -0.214, -0.010, 0.004), (0.022, 0.648, -0.214, 0.010, 0.004),
                                 (0.0, 0.622, -0.200, 0.0, 0.008)]:
        pts, rads = [], []
        for k in range(6):
            t = k / 5.0
            pts.append((sx + dx * t + 0.006 * math.sin(t * 6.0 + sx * 40), sy - 0.060 * t, sz + dz * t + 0.005 * math.cos(t * 5.0)))
            rads.append(0.0105 * (1.0 - 0.58 * t) + 0.0022)
        v0 = len(m.pos)
        tube(m, pts, rads, 'hair', w, seg=5, cap=True, uv_fn=lambda t, a: uv('hair', 0.3 + 0.4 * ((a + 1) % 1), 0.2 + 0.6 * t))
        m.tag(v0, len(m.pos), 'ponyTip', 1.0)

    # ---- orange metallic cuff wrapped round the ponytail base, hugging the crown
    c = np.array([0.0, 0.862, -0.084])
    axis = np.array([0.0, 0.46, -0.89])
    axis = axis / np.linalg.norm(axis)
    u = np.array([1.0, 0.0, 0.0])
    v = np.cross(axis, u)
    v = v / np.linalg.norm(v)
    v0 = len(m.pos)
    for (rad, tr, n_pts, vu0, vu1) in ((0.038, 0.0085, 12, 0.06, 0.42), (0.042, 0.0045, 12, 0.50, 0.62), (0.033, 0.0042, 12, 0.66, 0.78)):
        ring = [tuple(c + rad * (math.cos(2 * math.pi * i / n_pts) * u + math.sin(2 * math.pi * i / n_pts) * v)) for i in range(n_pts)]
        tube(m, ring, [tr] * n_pts, 'metal', w, seg=4, closed=True, cap=False,
             uv_fn=lambda t, a, a0=vu0, a1=vu1: uv('metal', 0.04 + 0.42 * (a % 1.0), a0 + (a1 - a0) * t))
    for ang in (-0.95, 0.95, 2.3):
        p = c + 0.041 * (math.cos(ang) * u + math.sin(ang) * v)
        ellipsoid_custom(m, tuple(p), (0.0058, 0.0058, 0.0058), 'metal', w, lat_seg=4, lon_seg=6,
                         uv_fn=lambda uu, vv: uv('metal', 0.1 + 0.2 * uu, 0.10 + 0.16 * vv))
    m.tag(v0, len(m.pos), 'pony', 1.0)


# ------------------------------------------------------------------ body and outfit
def add_simone_body(m, B):
    # bare torso core: shoulders, back, midriff
    rows = [(0.040, 0.002, 0.002, 0.002), (0.100, 0.002, 0.002, 0.002), (0.160, 0.002, 0.002, 0.002),
            (0.220, 0.002, 0.002, 0.002), (0.280, 0.002, 0.002, 0.002), (0.340, 0.003, 0.003, 0.003),
            (0.400, 0.003, 0.003, 0.003), (0.442, 0.002, 0.002, 0.002), (0.466, 0.001, 0.001, 0.001),
            (0.482, 0.0, 0.0, 0.0), (0.493, 0.0, 0.0, 0.0)]
    shell_loft(m, B, rows, 24, 'skin', cap_top=True)

    # ---- bold turquoise cropped performance shell (V-neck front and back, wide straps)
    seg = 32
    hem = 0.298
    nrow = 10

    def top_y(af):
        a = abs(af)
        ty = 0.408
        ty += 0.046 * math.exp(-((a - 1.04) / 0.46) ** 2)
        ty += 0.046 * math.exp(-((a - 2.10) / 0.46) ** 2)
        ty -= 0.011 * math.exp(-(af / 0.50) ** 2)
        ty -= 0.010 * math.exp(-((a - math.pi) / 0.50) ** 2)
        return ty

    idx = []
    for j in range(nrow + 1):
        t = j / float(nrow)
        ids = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            af = a if a <= math.pi else a - 2 * math.pi
            ty = top_y(af)
            y = hem + (ty - hem) * t
            off = 0.0056 + 0.0030 * math.sin(math.pi * min(1.0, t * 1.08)) + 0.0022 * math.exp(-((abs(af) - 0.50) / 0.40) ** 2) * t
            r = _shell(B, y, off, off, off * 0.9, w_torso_y(y))
            sa, ca = _se(math.sin(a), 0.92), _se(math.cos(a), 0.92)
            rz = r['rz'] if ca >= 0 else r['rzb']
            ids.append(m.add_vert((r['cx'] + r['rx'] * sa, y, r['cz'] + rz * ca),
                                  uv('hoodie', 0.03 + 0.94 * (i / float(seg)), 0.04 + 0.92 * (1.0 - t)), r['w']))
        idx.append(ids)
    for j in range(nrow):
        for i in range(seg):
            k = (i + 1) % seg
            m.add_quad(idx[j][i], idx[j][k], idx[j + 1][k], idx[j + 1][i])
    # ivory hem band and neckline trim
    hem_pts = [B.torso_point(hem, 2 * math.pi * i / 24, 0.0086) for i in range(24)]
    tube(m, hem_pts, [0.0040] * 24, 'tank', w_torso_y(hem), seg=4, closed=True, cap=False,
         uv_fn=lambda t, a: uv('tank', 0.5, 0.50))
    top_pts = []
    for i in range(24):
        a = 2 * math.pi * i / 24
        af = a if a <= math.pi else a - 2 * math.pi
        top_pts.append(B.torso_point(top_y(af), a, 0.0082))
    tube(m, top_pts, [0.0034] * 24, 'tank', w_torso_y(0.40), seg=4, closed=True, cap=False,
         uv_fn=lambda t, a: uv('tank', 0.5, 0.78))

    # ---- short matching pleated skort over integrated performance shorts
    # compression shorts: high-waisted shell plus short leg tubes
    shell_loft(m, B, [(0.050, 0.0070, 0.0070, 0.0070), (0.070, 0.0104, 0.0104, 0.0104), (0.090, 0.0114, 0.0114, 0.0114),
                      (0.110, 0.0118, 0.0118, 0.0118), (0.132, 0.0120, 0.0120, 0.0120), (0.152, 0.0118, 0.0118, 0.0118),
                      (0.170, 0.0114, 0.0114, 0.0114), (0.190, 0.0102, 0.0102, 0.0102), (0.206, 0.0090, 0.0090, 0.0090),
                      (0.216, 0.0082, 0.0082, 0.0082)], 24, 'denim')
    for side in (1, -1):
        cx = side * B.leg_cx
        lseg = 12
        lidx = []
        for (y, off) in ((0.096, 0.0034), (0.070, 0.0042), (0.036, 0.0046), (0.006, 0.0046), (-0.028, 0.0044),
                         (-0.058, 0.0042), (-0.080, 0.0040), (-0.094, 0.0042)):
            rr = _interp_leg(y) * B.leg_r + off
            wv = w_leg_y(y, side)
            ids = []
            for i in range(lseg):
                u = i / lseg
                a = 2 * math.pi * u
                ids.append(m.add_vert((cx + rr * _se(math.sin(a), 0.95), y, -0.004 + rr * 0.96 * _se(math.cos(a), 0.96)),
                                      uv('denim', u, 0.08 + 0.84 * ((0.096 - y) / 0.190)), wv))
            lidx.append(ids)
        for j in range(len(lidx) - 1):
            lo, hi = lidx[j], lidx[j + 1]
            for i in range(lseg):
                k = (i + 1) % lseg
                m.add_quad(lo[i], lo[k], hi[k], hi[i])
        # thin turquoise hem band on each short leg
        band = [(cx + (_interp_leg(-0.090) * B.leg_r + 0.0058) * _se(math.sin(2 * math.pi * i / 12), 0.95), -0.090,
                 -0.004 + (_interp_leg(-0.090) * B.leg_r + 0.0058) * 0.96 * _se(math.cos(2 * math.pi * i / 12), 0.96)) for i in range(12)]
        tube(m, band, [0.0040] * 12, 'tank', w_leg_y(-0.090, side), seg=4, closed=True, cap=False,
             uv_fn=lambda t, a: uv('tank', 0.5, 0.50))

    # pleated skirt: 8 broad pleat groups, flaring from the hip to the upper thigh
    y_top, y_hem = 0.168, -0.050
    sseg = 56
    srow = 8
    grid = []
    for j in range(srow + 1):
        v = j / float(srow)
        y = y_top + (y_hem - y_top) * v
        base_off = 0.0180 + 0.0420 * (v ** 1.20)
        amp = 0.0020 + 0.0360 * (v ** 0.95)
        for_w = w_skirt(y)
        ids = []
        for i in range(sseg):
            u = i / float(sseg)
            a = 2 * math.pi * u
            ridge = 0.5 + 0.5 * math.cos(8.0 * (a - 0.20))
            pleat = (ridge ** 0.50 - 0.5) * 2.0   # +1 on the pleat ridge, -1 in the valley
            off = base_off + amp * pleat
            p = B.torso_point(max(y, -0.060), a, off)
            # put the skirt point at the real y (torso_point keeps y)
            p = (p[0], y, p[2])
            if y < 0.060:
                tt = clamp((0.060 - y) / 0.105, 0.0, 1.0) * 0.42
                cl = clamp(0.5 + p[0] / 0.170, 0.0, 1.0)
                wd = {}
                for bn, bw in dict(for_w).items():
                    wd[bn] = wd.get(bn, 0.0) + bw * (1.0 - tt)
                if tt > 0.001:
                    wd[THIGH_L] = wd.get(THIGH_L, 0.0) + tt * cl
                    wd[THIGH_R] = wd.get(THIGH_R, 0.0) + tt * (1.0 - cl)
                wv = [(k, w) for k, w in wd.items() if w > 1e-5]
            else:
                wv = for_w
            ids.append(m.add_vert(p, uv('rib', u, 0.05 + 0.91 * v), wv))
        grid.append(ids)
    for j in range(srow):
        for i in range(sseg):
            k = (i + 1) % sseg
            m.add_quad(grid[j][i], grid[j][k], grid[j + 1][k], grid[j + 1][i])
    # skort waistband (turquoise with ivory trim)
    shell_loft(m, B, [(0.200, 0.0125, 0.0125, 0.0125), (0.192, 0.0150, 0.0150, 0.0150), (0.176, 0.0162, 0.0162, 0.0162),
                      (0.162, 0.0172, 0.0172, 0.0172)], 28, 'rib',
               uv_fn=lambda u, v, j=0, i=0: uv('rib', u, 0.06 + 0.10 * v))
    wb = [B.torso_point(0.200, 2 * math.pi * i / 24, 0.0152) for i in range(24)]
    tube(m, wb, [0.0036] * 24, 'tank', w_torso_y(0.20), seg=4, closed=True, cap=False,
         uv_fn=lambda t, a: uv('tank', 0.5, 0.78))


def add_simone_arm_cuff(m, B, side):
    """Colour-block wrist cuff: teal / ivory / tangerine on her left wrist,
    tangerine / ivory / teal on her right, in the atlas sub-regions that carry
    each colour block."""
    region = 'tank' if side > 0 else 'leather'
    cx = side * B.arm_cx
    ys = [-0.082, -0.092, -0.108, -0.122, -0.134, -0.144]
    cseg = 16
    idx = []
    tarm = [y for y, _ in ARM_R][::-1]
    tmul = [r for _, r in ARM_R][::-1]
    for j, y in enumerate(ys):
        mul = float(np.interp(y, tarm, tmul))
        rr = 0.050 * B.arm_r * mul + 0.0068
        wv = w_arm_y(y, side)
        ids = []
        for i in range(cseg):
            a = 2 * math.pi * i / cseg
            p = (cx + rr * _se(math.sin(a), 0.96), y, 0.004 + rr * 0.92 * _se(math.cos(a), 0.92))
            v = j / float(len(ys) - 1)
            ids.append(m.add_vert(p, uv(region, i / float(cseg), v), wv))
        idx.append(ids)
    for j in range(len(ys) - 1):
        lo, hi = idx[j], idx[j + 1]
        for i in range(cseg):
            k = (i + 1) % cseg
            m.add_quad(lo[i], lo[k], hi[k], hi[i])


def add_simone_leg(m, B, side):
    add_leg_p3(m, B, side, 'skin', y_top=0.030, y_bot=-0.885, seg=14)
    add_simone_sneaker(m, B, side)


def add_simone_sneaker(m, B, side):
    """White high-top court sneaker with turquoise and orange accents."""
    cx = side * B.leg_cx
    wf = w_leg_y(-0.905, side)
    # white upper: heel cup, arch and rounded toe box
    upper = [
        (-0.086, cx, -0.896, 0.032, 0.044),
        (-0.064, cx, -0.900, 0.038, 0.049),
        (-0.028, cx, -0.902, 0.042, 0.050),
        (0.016, cx, -0.905, 0.043, 0.048),
        (0.062, cx, -0.909, 0.043, 0.042),
        (0.104, cx, -0.914, 0.040, 0.034),
        (0.140, cx, -0.919, 0.034, 0.026),
        (0.166, cx, -0.922, 0.026, 0.018),
        (0.182, cx, -0.923, 0.014, 0.011),
    ]
    loft_z(m, upper, 'shoe', wf, seg=14, superellipse=0.86, cap_end=True, u0=0.08, u1=0.92, v0=0.08, v1=0.92)
    # flat court midsole + outsole: bottom exactly on the floor line (y -0.960)
    mid = [
        (-0.090, cx, -0.947, 0.032, 0.013),
        (-0.062, cx, -0.947, 0.040, 0.013),
        (-0.020, cx, -0.947, 0.045, 0.013),
        (0.030, cx, -0.947, 0.046, 0.013),
        (0.080, cx, -0.948, 0.045, 0.012),
        (0.126, cx, -0.949, 0.040, 0.012),
        (0.160, cx, -0.950, 0.031, 0.010),
        (0.184, cx, -0.951, 0.016, 0.008),
    ]
    loft_z(m, mid, 'sole', wf, seg=14, superellipse=0.80, cap_end=True, u0=0.06, u1=0.94, v0=0.06, v1=0.94)

    # high-top collar around the ankle: padded white cuff to just above the ankle
    cseg = 12
    cidx = []
    for (y, rx, rz) in ((-0.792, 0.046, 0.050), (-0.820, 0.047, 0.052), (-0.862, 0.048, 0.054),
                        (-0.900, 0.048, 0.055), (-0.914, 0.045, 0.052)):
        wv = w_leg_y(y, side)
        ids = []
        for i in range(cseg):
            a = 2 * math.pi * i / cseg
            p = (cx + rx * _se(math.sin(a), 0.92), y, -0.008 + rz * _se(math.cos(a), 0.92))
            ids.append(m.add_vert(p, uv('shoe', 0.12 + 0.76 * (i / float(cseg)), 0.10 + 0.8 * ((-0.792 - y) / 0.122)), wv))
        cidx.append(ids)
    for j in range(len(cidx) - 1):
        lo, hi = cidx[j], cidx[j + 1]
        for i in range(cseg):
            k = (i + 1) % cseg
            m.add_quad(lo[i], lo[k], hi[k], hi[i])
    # turquoise padded collar ring and orange ankle strap
    for (y, rx, rz, reg, vv, tr) in ((-0.794, 0.0475, 0.0515, 'tank', 0.24, 0.0062), (-0.850, 0.0485, 0.0545, 'leather', 0.30, 0.0048)):
        ring = [(cx + rx * _se(math.sin(2 * math.pi * i / 12), 0.92), y, -0.008 + rz * _se(math.cos(2 * math.pi * i / 12), 0.92)) for i in range(12)]
        wv = w_leg_y(y, side)
        tube(m, ring, [tr] * 12, reg, wv, seg=4, closed=True, cap=False, uv_fn=lambda t, a, vv=vv: uv(reg, a, vv))
    # tongue and laces on the front of the high-top
    wv_t = w_leg_y(-0.860, side)
    box(m, (cx, -0.845, 0.049), (0.036, 0.105, 0.012), 'shoe', wv_t, uv_rect=(0.30, 0.10, 0.70, 0.90), rot_y=0.0)
    for k in range(4):
        y = -0.806 - k * 0.024
        box(m, (cx, y, 0.057 - k * 0.0012), (0.040, 0.0075, 0.008), 'tank', w_leg_y(y, side), uv_rect=(0.05, 0.74, 0.45, 0.82))
    # turquoise toe bumper
    ellipsoid_custom(m, (cx, -0.922, 0.160), (0.033, 0.014, 0.024), 'tank', wf, lat_seg=4, lon_seg=7,
                     uv_fn=lambda u, v: uv('tank', 0.05 + 0.40 * u, 0.12 + 0.16 * v))
    # side accents on the outer face: tangerine slash over a turquoise bar
    ox = cx + side * 0.041
    box(m, (ox, -0.902, 0.030), (0.008, 0.022, 0.090), 'leather', wf, uv_rect=(0.10, 0.40, 0.90, 0.60))
    box(m, (ox + side * 0.001, -0.922, 0.046), (0.008, 0.010, 0.070), 'tank', wf, uv_rect=(0.10, 0.10, 0.90, 0.22))
    # orange heel pull tab
    box(m, (cx, -0.807, -0.061), (0.018, 0.030, 0.009), 'leather', w_leg_y(-0.807, side), uv_rect=(0.1, 0.40, 0.9, 0.60))


def add_simone_pom(m, side):
    """One compact ribbon pom with a modelled handle: orange on her right hand,
    teal on her left.  Everything is tagged rigidly to the 'pomR'/'pomL' visual
    helper whose pivot sits inside the closed fist, so the pom rides the arm,
    compresses toward the grip near the sling and unfolds in the act."""
    region = 'eyes' if side < 0 else 'frame'       # orange right, teal left
    tag = 'pomR' if side < 0 else 'pomL'
    w = [(HEAD, 1.0)]
    v0 = len(m.pos)
    s = float(side)
    # handle: passes up through the curled fingers and fans out to the pom neck
    hpts = [(s * 0.222, -0.266, 0.042), (s * 0.223, -0.232, 0.047), (s * 0.227, -0.198, 0.052),
            (s * 0.244, -0.162, 0.057), (s * 0.270, -0.126, 0.063), (s * 0.298, -0.098, 0.070)]
    hrad = [0.0088, 0.0106, 0.0108, 0.0100, 0.0102, 0.0128]
    tube(m, hpts, hrad, region, w, seg=6, cap=True, uv_fn=lambda t, a: uv(region, 0.10 + 0.8 * ((a + 1) % 1), 0.10 + 0.75 * t))
    # ivory grip knob below the fist and a collar at the neck
    ellipsoid_custom(m, (s * 0.222, -0.272, 0.040), (0.0135, 0.0125, 0.0135), 'tank', w, lat_seg=4, lon_seg=6,
                     uv_fn=lambda u, v: uv('tank', 0.35 + 0.3 * u, 0.74 + 0.08 * v))
    ellipsoid_custom(m, (s * 0.297, -0.100, 0.069), (0.0190, 0.0125, 0.0180), 'metal', w, lat_seg=4, lon_seg=7,
                     uv_fn=lambda u, v: uv('metal', 0.1 + 0.3 * u, 0.10 + 0.25 * v))
    # ribbon cluster: twisted satin loops and short streamers around a compact core
    P = np.array([s * 0.310, -0.016, 0.076])
    ellipsoid_custom(m, tuple(P), (0.041, 0.041, 0.041), region, w, lat_seg=4, lon_seg=7,
                     uv_fn=_ell_loop_uv(region, 0.1, 0.1))
    loops = [
        ((1.0, 0.0, 0.0), 0.058, 0.00), ((0.0, 1.0, 0.2), 0.056, 0.50), ((0.2, 0.0, 1.0), 0.060, 1.00),
        ((1.0, 1.0, 0.6), 0.056, 1.55), ((1.0, -1.0, 0.5), 0.057, 2.35), ((0.5, 0.8, -0.9), 0.056, 3.15),
    ]
    n_loop = 9
    for li, (nrm, rad, off) in enumerate(loops):
        n = np.array(nrm, dtype=float)
        n = n / np.linalg.norm(n)
        ref = np.array([0.31, 0.95, 0.05]) if abs(n[1]) < 0.9 else np.array([1.0, 0.0, 0.0])
        uu = np.cross(n, ref)
        uu = uu / np.linalg.norm(uu)
        vv = np.cross(n, uu)
        ctr = P + 0.010 * np.array([math.cos(off), math.sin(off), math.cos(off * 0.7)])
        pts, rads = [], []
        for i in range(n_loop):
            th = 2 * math.pi * i / n_loop + off * 0.4
            wav = 0.008 * math.sin(3.0 * th + off)
            pts.append(tuple(ctr + (rad + wav) * (math.cos(th) * uu + math.sin(th) * vv)))
            rads.append(0.0126 if i % 2 == 0 else 0.0072)
        tube(m, pts, rads, region, w, seg=4, closed=True, cap=False,
             uv_fn=lambda t, a, o=off: uv(region, 0.05 + 0.9 * ((a + o * 0.13) % 1.0), 0.06 + 0.88 * t))
    streamers = [
        ((1.0, 0.35, 0.20), 0.090), ((-0.9, 0.55, 0.25), 0.086), ((0.25, 1.0, -0.25), 0.084),
        ((-0.35, -0.9, 0.35), 0.080), ((0.5, -0.25, 1.0), 0.082), ((-0.6, -0.2, -0.95), 0.080),
    ]
    for si, (dr, ln) in enumerate(streamers):
        d = np.array(dr, dtype=float)
        d = d / np.linalg.norm(d)
        pts, rads = [], []
        for k in range(3):
            t = k / 2.0
            twist = 0.012 * math.sin(t * 4.2 + si)
            p = P + d * (0.036 + (ln - 0.036) * t) + np.array([twist, 0.0, twist * 0.6])
            pts.append(tuple(p))
            rads.append(0.0105 * (1.0 - 0.48 * t) + 0.0030)
        tube(m, pts, rads, region, w, seg=4, cap=True, uv_fn=lambda t, a, si=si: uv(region, 0.05 + 0.9 * ((a + si * 0.11) % 1.0), 0.08 + 0.84 * t))
    m.tag(v0, len(m.pos), tag, 1.0)


def build_simone_sparks_p6(m, cfg):
    B = SIMONE
    add_head_p3(m, B, SIMONE_LOOK)
    add_simone_hair(m, B)
    add_simone_body(m, B)
    for side in (1, -1):
        add_arm_p3(m, B, side, 'skin', seg=12)
        add_hand_p3(m, side, cx=side * B.hand_cx, region='skin', hs=B.hand_s, curl_add=0.05)
        add_simone_arm_cuff(m, B, side)
        add_simone_leg(m, B, side)
        add_simone_pom(m, side)


# ------------------------------------------------------------------ face grin
def _grin_face(img):
    """Overlay a confident open grin: dark mouth cavity that covers the resting
    lower lip, a clean band of ivory teeth with fine separators, and a freshly
    painted glossy lower lip under the opening."""
    g = SIMONE_LOOK['grin']
    lp = SIMONE_LOOK['lips']
    ss = 2
    big = img.convert('RGB').resize((512 * ss, 512 * ss), Image.LANCZOS)
    Wp = 512 * ss
    sc = Wp / float(FACE_SPAN)

    def P(x, y):
        return ((0.5 + x / FACE_SPAN) * Wp, (FACE_TOP - y) / FACE_SPAN * Wp)

    wl = g['w']
    y0 = lp['y0']
    lift = lp['lift']
    upper_h = g['upper']
    low_h = g['low']
    n = 26

    def top_y(t):
        return y0 + lift * (t * t) * 1.08 - 0.0004 * (1.0 - t * t)

    def bot_y(t):
        return top_y(t) - low_h * max(0.0, 1.0 - t * t) ** 0.72

    ts = [-1.12 + 2.24 * k / n for k in range(n + 1)]

    def lip_base(t):
        if abs(t) <= 1.0:
            return bot_y(t)
        return y0 + lift * 1.02

    lip_hi = [(wl * t * 1.02, lip_base(t) + 0.0002) for t in ts]
    lip_lo = []
    for t in ts:
        thick = 0.0050 * max(0.0, 1.0 - (abs(t) / 1.12) ** 2) ** 0.62
        lip_lo.append((wl * t * 1.02, lip_base(t) - thick))

    layer = Image.new('RGBA', (Wp, Wp), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    # open mouth cavity
    top_pts = [(wl * t, top_y(t)) for t in [-1.0 + 2.0 * k / n for k in range(n + 1)]]
    bot_pts = [(wl * t, bot_y(t)) for t in [-1.0 + 2.0 * k / n for k in range(n + 1)]]
    d.polygon([P(x, y) for x, y in top_pts] + [P(x, y) for x, y in bot_pts[::-1]], fill=tuple(g['depth']) + (255,))
    # upper teeth band
    tw = 0.88
    nt = 24
    teeth_top, teeth_bot = [], []
    for k in range(nt + 1):
        t = -tw + 2.0 * tw * k / nt
        x = wl * t
        yt = top_y(t) + 0.0002
        curve = max(0.0, 1.0 - (abs(t) / tw) ** 2)
        depth = 0.0008 + (upper_h - 0.0008) * curve ** 0.55
        teeth_top.append((x, yt))
        teeth_bot.append((x, yt - depth))
    d.polygon([P(x, y) for x, y in teeth_top] + [P(x, y) for x, y in teeth_bot[::-1]], fill=tuple(g['teeth']) + (252,))
    for tx in (-0.66, -0.33, 0.0, 0.33, 0.66):
        t = tx * tw
        x = wl * t
        yt = top_y(t) + 0.0002
        depth = 0.0008 + (upper_h - 0.0008) * max(0.0, 1.0 - (abs(t) / tw) ** 2) ** 0.55
        d.line([P(x, yt), P(x, yt - depth * 0.93)], fill=(146, 116, 96, 150), width=max(1, int(round(0.00055 * sc))))
    # soft shadow at the mouth corners and a hint of lower teeth deep in the cavity
    for sgn in (-1.0, 1.0):
        cx, cy = P(sgn * wl * 0.955, y0 + lift * 0.95)
        r = 0.0024 * sc
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(64, 20, 24, 140))
    # lower lip under the open mouth
    d.polygon([P(x, y) for x, y in lip_hi] + [P(x, y) for x, y in lip_lo[::-1]], fill=tuple(lp['bot']) + (255,))
    mid_pts = [((xh + xl) * 0.5, (yh + yl) * 0.5 + 0.0002) for (xh, yh), (xl, yl) in zip(lip_hi, lip_lo)
               if abs(xh) < wl * 0.78]
    d.line([P(x, y) for x, y in mid_pts], fill=tuple(lp['mid']) + (210,), width=max(1, int(round(0.0021 * sc))))
    hl = [((xh + xl) * 0.5, (yh + yl) * 0.5 + 0.0009) for (xh, yh), (xl, yl) in zip(lip_hi, lip_lo)
          if abs(xh) < wl * 0.34]
    if len(hl) >= 2:
        d.line([P(x, y) for x, y in hl], fill=(240, 140, 146, 140), width=max(1, int(round(0.0010 * sc))))
    # upper lip edge and shadow beneath it
    d.line([P(x, y) for x, y in top_pts], fill=(104, 26, 32, 150), width=max(1, int(round(0.0009 * sc))))
    out = Image.alpha_composite(big.convert('RGBA'), layer).convert('RGB')
    return out.resize((512, 512), Image.LANCZOS)


# ------------------------------------------------------------------ atlas
def _fabric(rgb, seed, w=256, h=256, weave=0.025, sheen=0.06, sheen_rgb=(180, 255, 250)):
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    rng = np.random.RandomState(seed)
    base = np.array(rgb, np.float32)[None, None, :] * np.ones((h, w, 1), np.float32)
    v = yy / max(1.0, h - 1.0)
    u = xx / max(1.0, w - 1.0)
    sheen_w = np.clip(np.sin((u * 2.2 + v * 1.4) * math.pi + 0.4), 0, 1) ** 4
    base = base * (1.0 + sheen * sheen_w[..., None]) + np.array(sheen_rgb, np.float32)[None, None, :] * (sheen * 0.55 * sheen_w[..., None])
    knit = (np.sin(xx * 0.85) * np.sin(yy * 0.85)) * (weave * 255.0)
    grain = rng.normal(0.0, 1.8, (h, w, 1))
    return np.clip(base + knit[..., None] + grain, 0, 255).astype(np.float32)


def _ribbon_tex(rgb, hi, fold, seed, w=64, h=64):
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u = xx / max(1.0, w - 1.0)
    v = yy / max(1.0, h - 1.0)
    rng = np.random.RandomState(seed)
    base = np.array(rgb, np.float32)[None, None, :] * np.ones((h, w, 1), np.float32)
    band = 0.5 + 0.5 * np.sin((u * 3.0 + v * 1.6) * 2 * math.pi + 0.7)
    crease = np.clip(np.sin((u * 5.0 - v * 2.2) * 2 * math.pi), 0, 1) ** 3
    out = base * (1.0 + 0.16 * band[..., None]) + np.array(hi, np.float32)[None, None, :] * (0.42 * (band[..., None] ** 2.2))
    out = out * (1.0 - 0.34 * crease[..., None]) + np.array(fold, np.float32)[None, None, :] * (0.20 * crease[..., None])
    out += rng.normal(0.0, 1.6, (h, w, 1))
    return np.clip(out, 0, 255).astype(np.float32)


def paint_simone_atlas(base, normal, defn=None):
    arr = np.array(base).copy()
    # ---- turquoise cropped performance shell with the large ivory V, edged in
    # tangerine, on the front (wrapped around u=0) and repeated on the back (u=0.5)
    top = _fabric((16, 168, 170), 601, weave=0.022, sheen=0.10, sheen_rgb=(140, 250, 240))
    yy, xx = np.mgrid[0:256, 0:256].astype(np.float32)
    u = xx / 255.0
    v = yy / 255.0
    du_f = np.minimum(u, 1.0 - u)
    lf = 0.168 * np.maximum(0.0, 0.975 - v) ** 0.95
    du_b = np.abs(u - 0.5)
    lb = 0.150 * np.maximum(0.0, 0.965 - v) ** 0.95
    for du, ln in ((du_f, lf), (du_b, lb)):
        edge = np.abs(du - ln) < 0.041
        inner = np.abs(du - ln) < 0.026
        top[edge] = np.array((250, 120, 36), np.float32)
        top[inner] = np.array((246, 238, 218), np.float32)
    # subtle fold shading on the turquoise sides, and a fine vertical seam at the sides
    side_shade = 0.90 + 0.14 * np.exp(-((du_f - 0.30) / 0.07) ** 2)
    top *= side_shade[..., None]
    # collar/hem darkening at the very top and bottom of the shell
    top *= (0.90 + 0.10 * np.maximum(0.0, np.sin(np.clip(v, 0, 1) * math.pi)) ** 0.4)[..., None]
    _put(arr, REGIONS['hoodie'], top)

    # ---- pleated skort: turquoise with ridge highlights and valley shadows
    yy, xx = np.mgrid[0:64, 0:256].astype(np.float32)
    u = xx / 255.0
    v = yy / 63.0
    a = 2.0 * math.pi * u
    ridge = 0.5 + 0.5 * np.cos(8.0 * (a - 0.20))
    rib = np.zeros((64, 256, 3), np.float32)
    rib[:] = np.array((14, 146, 150), np.float32)
    rib = rib * (0.74 + 0.44 * ridge[..., None] ** 0.62) + np.array((120, 236, 226), np.float32)[None, None, :] * (0.16 * ridge[..., None] ** 2.2)
    rib *= (0.93 + 0.08 * (1.0 - v))[..., None]
    rib[v > 0.935] = (244, 236, 214)
    weave = (np.sin(xx * 1.3) * np.sin(yy * 1.3)) * 3.0
    rib = np.clip(rib + weave[..., None], 0, 255)
    _put(arr, REGIONS['rib'], rib)

    # ---- dark teal compression shorts
    shorts = _fabric((15, 82, 90), 603, weave=0.03, sheen=0.12, sheen_rgb=(90, 210, 205))
    _put(arr, REGIONS['denim'], shorts)

    # ---- colour-block cuffs: leather = her right wrist (tangerine / ivory / teal),
    # tank = her left wrist (teal / ivory / tangerine) with accents elsewhere
    lh, lw = 192, 256
    lv = np.linspace(0, 1, lh, dtype=np.float32)[:, None] * np.ones((1, lw), np.float32)
    lea = np.zeros((lh, lw, 3), np.float32)
    lea[:] = (244, 118, 34)
    lea[(lv >= 0.20) & (lv < 0.36)] = (244, 236, 214)
    lea[(lv >= 0.72) & (lv < 0.86)] = (244, 236, 214)
    lea[lv >= 0.86] = (22, 178, 176)
    lknit = (np.sin(np.arange(lw, dtype=np.float32)[None, :] * 0.9) * np.sin(np.arange(lh, dtype=np.float32)[:, None] * 0.9)) * 4.0
    lea = np.clip(lea + lknit[..., None], 0, 255)
    _put(arr, REGIONS['leather'], lea)
    tk = np.zeros((256, 256, 3), np.float32)
    tk[:] = (22, 182, 180)
    tk[: int(256 * 0.20)] = (22, 182, 180)
    tk[int(256 * 0.20): int(256 * 0.36)] = (244, 236, 214)
    tk[int(256 * 0.72): int(256 * 0.86)] = (244, 236, 214)
    tk[int(256 * 0.86):] = (246, 120, 34)
    tky = np.arange(256, dtype=np.float32)[:, None]
    tk *= (0.95 + 0.06 * np.sin(tky * 0.11))[..., None]
    _put(arr, REGIONS['tank'], tk)

    # ---- white leather court sneaker upper, white midsole with a tangerine line
    shx0, shy0, shx1, shy1 = REGIONS['shoe']
    shoe = _fabric((240, 240, 236), 605, w=shx1 - shx0, h=shy1 - shy0, weave=0.012, sheen=0.05, sheen_rgb=(255, 255, 255))
    sy, sx = np.mgrid[0:shy1 - shy0, 0:shx1 - shx0].astype(np.float32)
    sw = float(shx1 - shx0)
    seam = np.exp(-((sx / sw - 0.16) / 0.018) ** 2) + np.exp(-((sx / sw - 0.86) / 0.018) ** 2)
    shoe *= (1.0 - 0.16 * seam)[..., None]
    _put(arr, REGIONS['shoe'], shoe)
    sole = np.zeros((64, 256, 3), np.float32)
    sole[:] = (238, 238, 234)
    sole[26:36] = (246, 120, 34)
    sole[50:] = (24, 168, 170)
    sole[:4] = (206, 206, 202)
    _put(arr, REGIONS['sole'], sole)

    # ---- orange metallic cuff, studs and pom collar ('metal' left of FRAME_RECT)
    my, mx = np.mgrid[0:64, 0:256].astype(np.float32)
    mu = mx / 255.0
    mv = my / 63.0
    metal = np.zeros((64, 256, 3), np.float32)
    metal[:] = (234, 116, 30)
    spec = np.clip(np.sin((mu * 3.0 + mv * 0.6) * 2 * math.pi + 0.4), 0, 1) ** 5
    metal = metal * (0.88 + 0.26 * spec[..., None]) + np.array((255, 200, 120), np.float32)[None, None, :] * (0.60 * spec[..., None])
    metal *= (0.86 + 0.18 * np.sin(mv * math.pi))[..., None]
    _put(arr, REGIONS['metal'], metal)
    # ---- teal ribbon pom ('frame' sub-rect) and orange ribbon pom ('eyes')
    _put(arr, FRAME_RECT, _ribbon_tex((16, 170, 164), (150, 246, 236), (6, 76, 82), 607, 128, 64))
    ey0, ex0, ey1, ex1 = REGIONS['eyes']
    _put(arr, REGIONS['eyes'], _ribbon_tex((240, 110, 26), (255, 190, 108), (136, 52, 12), 609, ex1 - ex0, ey1 - ey0))

    # ---- defined dark brown curls
    hair = _fabric((28, 18, 14), 611, weave=0.02, sheen=0.06, sheen_rgb=(120, 88, 60))
    hy, hx = np.mgrid[0:256, 0:256].astype(np.float32)
    hu = hx / 255.0
    hv = hy / 255.0
    coil = 0.5 + 0.5 * np.sin((hu * 15.0 + hv * 5.0 + 0.55 * np.sin(hv * 19.0)) * 2 * math.pi)
    coil2 = 0.5 + 0.5 * np.sin((hu * 8.0 - hv * 11.0 + 0.45 * np.sin(hu * 13.0)) * 2 * math.pi)
    sheen = np.clip(coil, 0, 1) ** 4 * 0.58 + np.clip(coil2, 0, 1) ** 5 * 0.42
    hair = hair * (0.90 + 0.20 * sheen[..., None]) + np.array((92, 64, 44), np.float32)[None, None, :] * (0.18 * sheen[..., None])
    _put(arr, REGIONS['hair'], hair)

    # ---- skin and face
    _put(arr, REGIONS['skin'], _skin_tex(REGIONS['skin'], SIMONE_LOOK['skin'], 613))
    bx0, by0, bx1, by1 = BROW_RECT
    arr[by0:by1, bx0:bx1] = (30, 18, 12)
    face = _grin_face(paint_face_decal(SIMONE_LOOK, 512, 3))
    _put(arr, FACE_RECT, np.asarray(face).astype(np.float32))

    for name in ('hoodie', 'denim', 'leather', 'shoe', 'sole', 'rib', 'metal', 'tank', 'skin'):
        rx0, ry0, rx1, ry1 = REGIONS[name]
        if rx0 >= 4:
            arr[ry0:ry1, rx0 - 4:rx0] = arr[ry0:ry1, rx0:rx0 + 4]
    narr = np.array(normal).copy()
    narr[0:512, 0:512] = (128, 128, 255)
    return Image.fromarray(arr), Image.fromarray(narr)
