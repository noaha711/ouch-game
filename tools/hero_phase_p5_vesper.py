"""Phase 05: Vesper Hex, goth stage illusionist (Epic, 33,600).

Original custom geometry on the OUCH 11-body rig plus visual helper bones
(card, drape, fringe, bob, wrists, fingers, feet).  Built on the Phase 03
anatomy core shared with Marisol/others; her body tables, face, lavender bob
with black underside, sweetheart satin corset, shorts, hip drape, opaque
painted tights, platform boots and atlas are her own.
"""
import math
import numpy as np
from PIL import Image, ImageDraw

from hero_mesh import HEAD, TORSO, ARM_UL, ARM_UR, ARM_LL, ARM_LR, blend
from hero_v2_atlas import uv, uv_brow, REGIONS, BROW_RECT, FRAME_RECT, W, H
from hero_v2_parts import ellipsoid_custom, tube, box, w_torso_y, w_leg_y, w_neck_y, smooth, clamp
from hero_phase_p2_viper import _se, _cloth, loft_fb, loft_z, _ring, FACE_RECT
from hero_phase_p3_women import (
    Body, _shell, _interp_leg, w_skirt, add_head_p3, add_arm_p3, add_hand_p3,
    add_leg_p3, shell_loft, paint_face_decal, _skin_tex, _put, uv_rect, _interp_any,
)

# ------------------------------------------------------------------ body
VESPER_TORSO = [
    (0.070, 0.166, 0.099, 0.105, 0.000),
    (0.100, 0.161, 0.094, 0.100, 0.000),
    (0.126, 0.146, 0.087, 0.091, 0.001),
    (0.148, 0.118, 0.083, 0.084, 0.001),
    (0.170, 0.097, 0.080, 0.081, 0.001),
    (0.215, 0.104, 0.082, 0.082, 0.002),
    (0.270, 0.123, 0.091, 0.090, 0.004),
    (0.320, 0.139, 0.101, 0.095, 0.007),
    (0.365, 0.147, 0.106, 0.096, 0.010),
    (0.410, 0.146, 0.096, 0.090, 0.004),
    (0.442, 0.150, 0.085, 0.082, 0.000),
    (0.466, 0.122, 0.076, 0.075, -0.004),
    (0.480, 0.084, 0.066, 0.066, -0.006),
    (0.493, 0.057, 0.060, 0.062, -0.008),
]
VESPER_HEAD = [
    (0.600, 0.013, 0.025, 0.021, 0.050),
    (0.609, 0.026, 0.042, 0.034, 0.040),
    (0.622, 0.041, 0.057, 0.045, 0.028),
    (0.638, 0.056, 0.069, 0.057, 0.016),
    (0.653, 0.070, 0.080, 0.069, 0.008),
    (0.675, 0.080, 0.086, 0.082, 0.003),
    (0.699, 0.084, 0.087, 0.090, 0.001),
    (0.723, 0.080, 0.083, 0.097, -0.002),
    (0.747, 0.076, 0.079, 0.100, -0.004),
    (0.777, 0.070, 0.072, 0.094, -0.006),
    (0.806, 0.055, 0.055, 0.080, -0.008),
    (0.828, 0.031, 0.031, 0.050, -0.008),
    (0.836, 0.008, 0.008, 0.012, -0.008),
]
VESPER = Body(VESPER_TORSO, VESPER_HEAD, arm_cx=0.241, arm_r=0.90, leg_cx=0.101, leg_r=0.97,
              hand_cx=0.241, hand_s=0.96, face_push=(1.05, 1.0, 1.02), neck=(0.96, 0.96))
VESPER_HAIRLINE = [(0, 0.762), (18, 0.768), (40, 0.756), (64, 0.726), (90, 0.704),
                   (116, 0.678), (146, 0.652), (180, 0.642)]

VESPER_LOOK = {
    'skin': (215, 197, 164),
    'eye': dict(ey=0.7050, ex=0.0312, w=0.0122, h_up=0.0046, h_lo=0.0032, hood=0.0004, gaze=0.0002, gaze_y=0.0002,
                sclera=(244, 240, 232), iris=((26, 20, 38), (88, 72, 124), (154, 140, 182)), ir=0.0058),
    'liner': dict(line=(18, 10, 20), a=253, thick=0.0029, wing=0.0056, lift=0.0070, flick=0.0032,
                  crease=(128, 112, 92), crease_a=105, lower=(52, 38, 56), lower_a=140, lash_a=232),
    'brow': dict(sides=[
        (-1.0, 0.0118, 0.0562, 0.0034, 0.7238, -0.0010, 0.0042, (44, 34, 58), 236),
        (1.0, 0.0118, 0.0568, 0.0062, 0.7304, -0.0018, 0.0044, (44, 34, 58), 240)]),
    'nose_w': 0.94,
    'lips': dict(w=0.0238, y0=0.6540, lift=0.0024, smirk=0.0008, up=0.0048, dip=0.0014, low=0.0080, peak=0.34,
                 top=(84, 30, 76), mid=(134, 52, 110), bot=(88, 32, 78), line=(40, 12, 34)),
    'blush': ((196, 162, 140), 36),
    'contour': ((122, 106, 76), 98),
    'jaw_line': ((112, 96, 70), 92),
    'freckles': None,
    'mark': (0.034, 0.646, (44, 28, 34)),
    'lash3d': dict(ey=0.7050, edge=[(-0.0120, -0.0008, 0.0016), (-0.0064, 0.0036, 0.0019), (0.0010, 0.0047, 0.0020),
                                     (0.0074, 0.0037, 0.0019), (0.0122, 0.0022, 0.0017), (0.0176, 0.0052, 0.0007)]),
}


def _v_hairline_y(a_deg):
    a = abs((a_deg + 180.0) % 360.0 - 180.0)
    tab = VESPER_HAIRLINE
    for i in range(len(tab) - 1):
        d0, y0 = tab[i]
        d1, y1 = tab[i + 1]
        if d0 <= a <= d1:
            t = (a - d0) / (d1 - d0)
            t = t * t * (3 - 2 * t)
            return y0 + (y1 - y0) * t
    return tab[-1][1]


def add_vesper_hair(m, B):
    """Opaque lavender scalp cap, a sharp chin-length bob with a black underside
    and an asymmetric fringe swept across her right brow.  The cap stays on the
    skull; the bob shell and fringe ends blend onto damped visual helpers
    ('bob', 'fringe')."""
    w = [(HEAD, 1.0)]
    seg = 26
    rows = []
    for j in range(9):
        t = j / 8.0
        row = []
        for i in range(seg):
            a_deg = 360.0 * i / seg
            yh = _v_hairline_y(a_deg)
            y = yh + (0.838 - yh) * (t ** 0.85)
            a = 2 * math.pi * i / seg
            part = 0.008 * math.sin(math.pi * min(1.0, t * 1.12)) * (0.70 + 0.30 * math.cos(a - 0.5))
            off = 0.0085 * (1.0 - 0.42 * t) + max(0.0, part)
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

    # ---- bob shell: open at the face, sharp jaw length, slight flare at the ends
    def shell(region, ys, offs, a_open, uvv, vv0, vv1):
        bseg = 22
        grid = []
        for j, y in enumerate(ys):
            row = []
            for i in range(bseg + 1):
                u = i / float(bseg)
                a = a_open + (2 * math.pi - 2 * a_open) * u
                sx, cz = _se(math.sin(a), 0.88), _se(math.cos(a), 0.86)
                rx, zf, zb, cc = B.head_at(y)
                zr = zf if cz >= 0 else zb
                p = ((rx + offs[j]) * sx, y, cc + (zr + offs[j]) * cz)
                row.append(m.add_vert(p, uv(region, 0.04 + 0.92 * u, vv0 + (vv1 - vv0) * j / float(len(ys) - 1)), w))
            grid.append(row)
        for j in range(len(ys) - 1):
            for i in range(bseg):
                m.add_quad(grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i])
        return grid

    # outer lavender bob, ends at the jaw line
    ys_o = [0.792, 0.770, 0.742, 0.708, 0.672, 0.636, 0.606, 0.590]
    offs_o = [0.013, 0.019, 0.023, 0.026, 0.028, 0.030, 0.028, 0.022]
    a_open = 0.78
    for y in ys_o:
        if y < 0.760:
            pass
    grid_o = None
    # build by hand so the 'bob' ramp tags only the bob vertices
    bseg = 22
    grid_o = []
    for j, y in enumerate(ys_o):
        row = []
        for i in range(bseg + 1):
            u = i / float(bseg)
            a = a_open + (2 * math.pi - 2 * a_open) * u
            sx, cz = _se(math.sin(a), 0.88), _se(math.cos(a), 0.86)
            rx, zf, zb, cc = B.head_at(y)
            zr = zf if cz >= 0 else zb
            p = ((rx + offs_o[j]) * sx, y, cc + (zr + offs_o[j]) * cz)
            row.append(m.add_vert(p, uv('hair', 0.04 + 0.92 * u, 0.05 + 0.88 * j / 7.0), w))
        grid_o.append(row)
    vo0 = grid_o[0][0]
    for j in range(len(ys_o) - 1):
        for i in range(bseg):
            m.add_quad(grid_o[j][i], grid_o[j][i + 1], grid_o[j + 1][i + 1], grid_o[j + 1][i])
    vo1 = len(m.pos)
    # inner black underside layer hangs a touch lower, visible at the nape
    ys_i = [0.760, 0.726, 0.690, 0.656, 0.626, 0.600, 0.586]
    offs_i = [0.010, 0.014, 0.017, 0.019, 0.020, 0.018, 0.012]
    grid_i = None
    vi0 = len(m.pos)
    for j, y in enumerate(ys_i):
        row = []
        for i in range(bseg + 1):
            u = i / float(bseg)
            a = a_open + 0.10 + (2 * math.pi - 2 * a_open - 0.20) * u
            sx, cz = _se(math.sin(a), 0.88), _se(math.cos(a), 0.86)
            rx, zf, zb, cc = B.head_at(y)
            zr = zf if cz >= 0 else zb
            p = ((rx + offs_i[j]) * sx, y, cc + (zr + offs_i[j]) * cz)
            row.append(m.add_vert(p, uv('rib', 0.04 + 0.92 * u, 0.08 + 0.84 * j / 6.0), w))
        if grid_i is not None:
            prev = grid_i
            for i in range(bseg):
                m.add_quad(prev[i], prev[i + 1], row[i + 1], row[i])
        grid_i = row
    vi1 = len(m.pos)
    for i in range(vo0, vi1):
        y = m.pos[i][1]
        wb = clamp((0.760 - y) / 0.120, 0.0, 1.0)
        wb = wb * wb * (3.0 - 2.0 * wb) * 0.85
        if wb > 0.001:
            m.tag(i, i + 1, 'bob', wb)

    # ---- asymmetric fringe: sweeping locks over her right brow
    def lock(pts, rads, tag='fringe', uv_v=(0.08, 0.92), region='hair'):
        v0 = len(m.pos)
        tube(m, pts, rads, region, w, seg=8, cap=True,
             uv_fn=lambda t, a: uv(region, 0.08 + 0.84 * ((a + 1) % 1), uv_v[0] + (uv_v[1] - uv_v[0]) * t))
        v1 = len(m.pos)
        if tag is not None:
            for i in range(v0, v1):
                y = m.pos[i][1]
                wf = clamp((0.822 - y) / 0.080, 0.0, 1.0)
                wf = wf * wf * (3.0 - 2.0 * wf) * 0.80
                if wf > 0.001:
                    m.tag(i, i + 1, 'fringe', wf)
        return v0

    # part on her left, the long fringe sweeps across the forehead to her right temple
    lock([(0.030, 0.842, 0.030), (-0.008, 0.826, 0.062), (-0.046, 0.800, 0.083), (-0.074, 0.764, 0.086),
          (-0.086, 0.722, 0.078), (-0.088, 0.684, 0.064), (-0.082, 0.656, 0.052)],
         [0.011, 0.019, 0.023, 0.023, 0.019, 0.013, 0.006], uv_v=(0.08, 0.80))
    lock([(0.018, 0.838, 0.040), (-0.016, 0.816, 0.075), (-0.050, 0.786, 0.090), (-0.072, 0.750, 0.088),
          (-0.080, 0.712, 0.080), (-0.078, 0.680, 0.068)],
         [0.010, 0.016, 0.019, 0.018, 0.013, 0.006], uv_v=(0.24, 0.86))
    # short side piece on her left, leaving the lifted brow clear
    lock([(0.036, 0.840, 0.032), (0.058, 0.818, 0.060), (0.074, 0.784, 0.066), (0.082, 0.748, 0.056),
          (0.080, 0.718, 0.044)],
         [0.009, 0.014, 0.016, 0.013, 0.005], uv_v=(0.30, 0.72))
    # short jaw-level side locks framing the cheeks (bob front edges)
    lock([(-0.078, 0.744, 0.030), (-0.086, 0.700, 0.040), (-0.086, 0.656, 0.040), (-0.076, 0.616, 0.032),
          (-0.062, 0.598, 0.026)], [0.010, 0.015, 0.015, 0.011, 0.005], tag=None, uv_v=(0.40, 0.92))
    lock([(0.080, 0.744, 0.022), (0.090, 0.700, 0.032), (0.090, 0.656, 0.032), (0.080, 0.616, 0.026),
          (0.066, 0.598, 0.020)], [0.010, 0.015, 0.015, 0.011, 0.005], tag=None, uv_v=(0.40, 0.92))
    # under-bob black layer at the nape, visible below the lavender ends
    lock([(0.0, 0.660, -0.070), (0.0, 0.622, -0.072), (0.0, 0.598, -0.062)], [0.070, 0.064, 0.040], tag=None,
         uv_v=(0.5, 0.88), region='rib')


def add_vesper_choker(m, B):
    """Black ribbon choker with a narrow silver diamond at the throat."""
    wn = w_neck_y(0.548)
    ring = [(0.053 * _se(math.sin(2 * math.pi * i / 16), 0.92), 0.548, -0.007 + 0.054 * _se(math.cos(2 * math.pi * i / 16), 0.92)) for i in range(16)]
    tube(m, ring, [0.0068] * 16, 'leather', wn, seg=6, closed=True, cap=False)
    # narrow silver diamond at the throat: slim vertical faceted stone
    ellipsoid_custom(m, (0.0, 0.548, 0.062), (0.0052, 0.0140, 0.0042), 'metal', wn, lat_seg=4, lon_seg=6,
                     uv_fn=lambda u, v: uv('metal', 0.1 + 0.3 * u, 0.25 + 0.5 * v))
    box(m, (0.0, 0.548, 0.060), (0.017, 0.008, 0.004), 'metal', wn)


def add_vesper_body(m, B):
    # bare torso core: shoulders, midriff and the back above the corset
    rows = [(0.060, 0.002, 0.002, 0.002), (0.120, 0.002, 0.002, 0.002), (0.180, 0.002, 0.002, 0.002),
            (0.240, 0.002, 0.002, 0.002), (0.300, 0.003, 0.003, 0.003), (0.360, 0.003, 0.003, 0.003),
            (0.410, 0.003, 0.003, 0.003), (0.442, 0.002, 0.002, 0.002), (0.466, 0.001, 0.001, 0.001),
            (0.482, 0.0, 0.0, 0.0), (0.493, 0.0, 0.0, 0.0)]
    shell_loft(m, B, rows, 24, 'skin', cap_top=True)

    # ---- satin violet sweetheart corset crop top with silver piping
    seg = 28
    hem = 0.286
    nrow = 10

    def top_y(af):
        return 0.420 + 0.024 * math.exp(-((abs(af) - 0.52) / 0.32) ** 2) - 0.030 * math.exp(-(af / 0.22) ** 2)

    idx = []
    for j in range(nrow + 1):
        t = j / float(nrow)
        ids = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            af = a if a <= math.pi else a - 2 * math.pi
            ty = top_y(af)
            y = hem + (ty - hem) * t
            off = 0.0052 + 0.0024 * math.sin(math.pi * min(1.0, t * 1.1)) + 0.0018 * math.exp(-((abs(af) - 0.50) / 0.34) ** 2) * t
            r = _shell(B, y, off, off, off * 0.9, w_torso_y(y))
            sa, ca = _se(math.sin(a), 0.92), _se(math.cos(a), 0.92)
            rz = r['rz'] if ca >= 0 else r['rzb']
            ids.append(m.add_vert((r['cx'] + r['rx'] * sa, y, r['cz'] + rz * ca),
                                  uv('hoodie', 0.03 + 0.94 * (i / float(seg)), 0.04 + 0.92 * t), r['w']))
        idx.append(ids)
    for j in range(nrow):
        for i in range(seg):
            k = (i + 1) % seg
            m.add_quad(idx[j][i], idx[j][k], idx[j + 1][k], idx[j + 1][i])
    # hem and sweetheart top edge silver piping
    hem_pts = [B.torso_point(hem, 2 * math.pi * i / 24, 0.0078) for i in range(24)]
    tube(m, hem_pts, [0.0036] * 24, 'metal', w_torso_y(hem), seg=6, closed=True, cap=False,
         uv_fn=lambda t, a: uv('metal', 0.1 + 0.3 * t, 0.25 + 0.5 * ((a + 1) % 1)))
    top_pts = []
    for i in range(28):
        a = 2 * math.pi * i / 28
        af = a if a <= math.pi else a - 2 * math.pi
        top_pts.append(B.torso_point(top_y(af), a, 0.0076))
    tube(m, top_pts, [0.0034] * 28, 'metal', w_torso_y(0.42), seg=6, closed=True, cap=False,
         uv_fn=lambda t, a: uv('metal', 0.1 + 0.3 * t, 0.25 + 0.5 * ((a + 1) % 1)))
    # vertical boning seams (silver piping) down the corset front and sides
    for af0 in (-2.30, -1.50, -0.95, -0.42, 0.0, 0.42, 0.95, 1.50, 2.30):
        pts = []
        for k in range(6):
            tt = k / 5.0
            y = hem + (top_y(af0) - hem) * tt
            pts.append(B.torso_point(y, af0, 0.0084))
        tube(m, pts, [0.0026] * 6, 'metal', w_torso_y(0.34), seg=5, cap=True)

    # ---- fitted high-waisted black shorts
    shell_loft(m, B, [(0.052, 0.0068, 0.0068, 0.0068), (0.070, 0.0100, 0.0100, 0.0100), (0.090, 0.0112, 0.0112, 0.0112),
                      (0.110, 0.0116, 0.0116, 0.0116), (0.132, 0.0118, 0.0118, 0.0118), (0.152, 0.0118, 0.0118, 0.0118),
                      (0.170, 0.0116, 0.0116, 0.0116), (0.188, 0.0104, 0.0104, 0.0104), (0.206, 0.0092, 0.0092, 0.0092),
                      (0.216, 0.0084, 0.0084, 0.0084)], 24, 'leather')
    wb = [B.torso_point(0.206, 2 * math.pi * i / 28, 0.0110) for i in range(28)]
    tube(m, wb, [0.0038] * 28, 'leather', w_torso_y(0.206), seg=6, closed=True, cap=False)
    wb2 = [B.torso_point(0.195, 2 * math.pi * i / 28, 0.0116) for i in range(28)]
    tube(m, wb2, [0.0024] * 28, 'metal', w_torso_y(0.195), seg=5, closed=True, cap=False,
         uv_fn=lambda t, a: uv('metal', 0.1 + 0.3 * t, 0.25 + 0.5 * ((a + 1) % 1)))
    for side in (1, -1):
        cx = side * B.leg_cx
        lseg = 16
        lidx = []
        for (y, off) in ((0.090, 0.0038), (0.070, 0.0046), (0.040, 0.0048), (0.004, 0.0046), (-0.034, 0.0044),
                         (-0.062, 0.0042), (-0.080, 0.0040), (-0.088, 0.0040)):
            rr = _interp_leg(y) * B.leg_r + off
            wv = w_leg_y(y, side)
            ids = []
            for i in range(lseg):
                u = i / lseg
                a = 2 * math.pi * u
                ids.append(m.add_vert((cx + rr * _se(math.sin(a), 0.95), y, -0.004 + rr * 0.96 * _se(math.cos(a), 0.96)),
                                      uv('leather', u, 0.10 + 0.8 * ((0.090 - y) / 0.178)), wv))
            lidx.append(ids)
        for j in range(len(lidx) - 1):
            lo, hi = lidx[j], lidx[j + 1]
            for i in range(lseg):
                k = (i + 1) % lseg
                m.add_quad(lo[i], lo[k], hi[k], hi[i])

    # ---- one short asymmetric purple hip drape on her left hip (helper 'drape')
    dseg = 5
    drow = 6
    grid = []
    for j in range(drow + 1):
        v = j / float(drow)
        ids = []
        for i in range(dseg + 1):
            u = i / float(dseg)
            a = 0.52 + 1.24 * u
            y_top = 0.204
            y_bot = -0.150 + 0.085 * u
            y = y_top + (y_bot - y_top) * v
            off = 0.019 + 0.026 * (v ** 1.25) + 0.006 * math.sin(math.pi * u)
            p = B.torso_point(y, a, off)
            ids.append(m.add_vert(p, uv('tank', 0.06 + 0.88 * u, 0.06 + 0.88 * v), w_skirt(max(y, 0.05))))
        grid.append(ids)
    v0 = grid[0][0]
    for j in range(drow):
        for i in range(dseg):
            m.add_quad(grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i])
    # silver hem piping on the drape
    hem_p = [B.torso_point(-0.150 + 0.085 * (i / 8.0), 0.52 + 1.24 * (i / 8.0), 0.019 + 0.026 + 0.006 * math.sin(math.pi * (i / 8.0)))
             for i in range(9)]
    hv0 = len(m.pos)
    tube(m, hem_p, [0.0028] * 9, 'metal', w_skirt(0.05), seg=5, cap=True)
    hv1 = len(m.pos)
    for i in range(v0, len(m.pos)):
        y = m.pos[i][1]
        wd = clamp((0.196 - y) / 0.150, 0.0, 1.0)
        wd = wd * wd * (3.0 - 2.0 * wd) * 0.95
        if wd > 0.001:
            m.tag(i, i + 1, 'drape', wd)


def add_vesper_boots(m, B, side):
    """Tall glossy black lace-up platform boots: sculpted ankle and arch inside,
    front lace panel (texture), silver eyelet strip, thick platform sole and a
    pronounced high block heel."""
    cx = side * B.leg_cx
    wf = w_leg_y(-0.905, side)
    # shaft: below-knee to ankle, glossy black leather
    shaft = [(-0.398, 0.013), (-0.420, 0.010), (-0.470, 0.009), (-0.530, 0.009), (-0.600, 0.008),
             (-0.670, 0.008), (-0.735, 0.008), (-0.790, 0.0095), (-0.830, 0.008)]
    seg = 16
    idx = []
    for (y, off) in shaft:
        rr = _interp_leg(y) * B.leg_r + off
        wv = w_leg_y(y, side)
        ids = []
        for i in range(seg):
            u = i / seg
            a = 2 * math.pi * u
            vv = (y + 0.830) / (0.830 - 0.398)
            ids.append(m.add_vert((cx + rr * _se(math.sin(a), 0.95), y, -0.004 + rr * 0.96 * _se(math.cos(a), 0.96)),
                                  uv('shoe', u, 0.05 + 0.90 * vv), wv))
        idx.append(ids)
    for j in range(len(idx) - 1):
        lo, hi = idx[j], idx[j + 1]
        for i in range(seg):
            k = (i + 1) % seg
            m.add_quad(lo[i], lo[k], hi[k], hi[i])
    # top cap ring
    y, rr, wv = -0.398, _interp_leg(-0.398) * B.leg_r + 0.013, w_leg_y(-0.398, side)
    c = m.add_vert((cx, y, -0.004), uv('shoe', 0.5, 0.95), wv)
    for i in range(seg):
        k = (i + 1) % seg
        m.add_face(c, idx[0][k], idx[0][i])
    # front lace panel (texture 'frame': criss-cross laces on black tongue) from cuff to instep
    ys_l = [-0.404, -0.440, -0.480, -0.530, -0.580, -0.630, -0.680, -0.725, -0.760]
    ncols = 5
    lrows = []
    for j, y in enumerate(ys_l):
        off = 0.0115
        if y < -0.74:
            off = 0.0125
        rr = _interp_leg(y) * B.leg_r + off
        wv = w_leg_y(y, side)
        ids = []
        for i in range(ncols):
            u = i / float(ncols - 1)
            a = -0.24 + 0.48 * u
            ids.append(m.add_vert((cx + rr * _se(math.sin(a), 0.95), y, -0.004 + rr * 0.96 * _se(math.cos(a), 0.96) + 0.004),
                                  uv('frame', 0.06 + 0.88 * u, 0.04 + 0.92 * (j / float(len(ys_l) - 1))), wv))
        lrows.append(ids)
    for j in range(len(lrows) - 1):
        for i in range(ncols - 1):
            m.add_quad(lrows[j][i], lrows[j][i + 1], lrows[j + 1][i + 1], lrows[j + 1][i])

    # sculpted boot foot: heel cup, clean ankle, arch descending into the toe box
    foot = [
        (-0.060, cx, -0.858, 0.030, 0.044),
        (-0.042, cx, -0.864, 0.034, 0.044),
        (-0.012, cx, -0.878, 0.036, 0.036),
        (0.020, cx, -0.896, 0.037, 0.028),
        (0.056, cx, -0.908, 0.038, 0.022),
        (0.096, cx, -0.916, 0.039, 0.018),
        (0.134, cx, -0.921, 0.038, 0.015),
        (0.166, cx, -0.922, 0.034, 0.013),
        (0.190, cx, -0.921, 0.026, 0.011),
        (0.204, cx, -0.919, 0.013, 0.008),
    ]
    loft_z(m, foot, 'shoe', wf, seg=16, superellipse=0.86, cap_end=True, u0=0.10, u1=0.90, v0=0.08, v1=0.92)
    # instep lace panel continuing over the arch
    lf = [(0.030, -0.902, 0.040, 0.008), (0.070, -0.912, 0.040, 0.007), (0.112, -0.918, 0.038, 0.006), (0.150, -0.921, 0.034, 0.005)]
    for k in range(len(lf) - 1):
        z0, y0, hw, hh = lf[k]
        z1, y1, hw1, hh1 = lf[k + 1]
        a = m.add_vert((cx - hw, y0 + hh, z0), uv('frame', 0.08, 0.04 + 0.40 * k), wf)
        b = m.add_vert((cx + hw, y0 + hh, z0), uv('frame', 0.92, 0.04 + 0.40 * k), wf)
        c2 = m.add_vert((cx + hw1, y1 + hh1, z1), uv('frame', 0.92, 0.40 + 0.40 * k), wf)
        d2 = m.add_vert((cx - hw1, y1 + hh1, z1), uv('frame', 0.08, 0.40 + 0.40 * k), wf)
        m.add_quad(a, b, c2, d2)
    # thick platform sole under the forefoot and arch
    plat = [
        (0.026, cx, -0.9395, 0.039, 0.0205),
        (0.060, cx, -0.9395, 0.043, 0.0205),
        (0.104, cx, -0.9395, 0.044, 0.0205),
        (0.148, cx, -0.9395, 0.043, 0.0205),
        (0.184, cx, -0.9395, 0.037, 0.0205),
        (0.212, cx, -0.941, 0.026, 0.0175),
    ]
    loft_z(m, plat, 'shoe', wf, seg=16, superellipse=0.80, cap_end=True, u0=0.06, u1=0.94, v0=0.10, v1=0.90)
    tread = [
        (0.020, cx, -0.957, 0.038, 0.0045),
        (0.060, cx, -0.958, 0.043, 0.0045),
        (0.104, cx, -0.958, 0.044, 0.0045),
        (0.148, cx, -0.958, 0.043, 0.0045),
        (0.184, cx, -0.958, 0.037, 0.0045),
        (0.214, cx, -0.958, 0.025, 0.0040),
    ]
    loft_z(m, tread, 'sole', wf, seg=14, superellipse=0.80, cap_end=True, u0=0.06, u1=0.94, v0=0.10, v1=0.90)
    # heel cup platform connecting the arch to the block heel
    sole_b = [
        (-0.078, cx, -0.904, 0.030, 0.012),
        (-0.054, cx, -0.910, 0.035, 0.013),
        (-0.024, cx, -0.916, 0.037, 0.012),
        (0.004, cx, -0.922, 0.038, 0.010),
    ]
    loft_z(m, sole_b, 'shoe', wf, seg=14, superellipse=0.82, cap_end=True, u0=0.06, u1=0.94, v0=0.10, v1=0.90)
    # pronounced high block heel: solid block from under the heel to the floor
    hb = [
        (-0.084, cx, -0.9195, 0.024, 0.0405),
        (-0.070, cx, -0.9195, 0.027, 0.0405),
        (-0.040, cx, -0.9195, 0.028, 0.0405),
        (-0.016, cx, -0.9195, 0.026, 0.0405),
    ]
    loft_z(m, hb, 'shoe', wf, seg=12, superellipse=0.62, cap_end=True, u0=0.06, u1=0.94, v0=0.10, v1=0.90)
    # heel top cap (small angled plate)
    hc = [(-0.080, cx, -0.878, 0.024, 0.004), (-0.050, cx, -0.884, 0.028, 0.005), (-0.018, cx, -0.892, 0.026, 0.004)]
    loft_z(m, hc, 'shoe', wf, seg=10, superellipse=0.7, cap_end=True, u0=0.1, u1=0.9, v0=0.1, v1=0.9)
    # silver eyelet strip along both edges of the lace panel
    for sgn in (-1, 1):
        pts = []
        for y in (-0.410, -0.470, -0.530, -0.590, -0.650, -0.710, -0.755):
            rr = _interp_leg(y) * B.leg_r + 0.0125
            a = sgn * 0.25
            pts.append((cx + rr * _se(math.sin(a), 0.95), y, -0.004 + rr * 0.96 * _se(math.cos(a), 0.96) + 0.004))
        tube(m, pts, [0.0022] * len(pts), 'metal', w_leg_y(-0.58, side), seg=5, cap=True)
    # ankle buckle strap with a silver buckle
    ring = [(cx + 0.044 * _se(math.sin(2 * math.pi * i / 14), 0.92), -0.806, -0.004 + 0.046 * _se(math.cos(2 * math.pi * i / 14), 0.92)) for i in range(14)]
    tube(m, ring, [0.0060] * 14, 'shoe', wf, seg=6, closed=True, cap=False)
    box(m, (cx + side * 0.046, -0.806, 0.010), (0.011, 0.020, 0.024), 'metal', wf)


def add_vesper_legs(m, B, side):
    # opaque painted tights: the leg surface itself is the dark sheer-look tight
    add_leg_p3(m, B, side, 'denim', y_top=0.030, y_bot=-0.842)
    add_vesper_boots(m, B, side)


def add_vesper_card(m, B):
    """One small violet stage card with a silver diamond, held in her right hand
    between index and middle finger.  Rigid to the visual helper 'card'."""
    w = [('__rigid_card', 1.0)] if False else [(HEAD, 1.0)]
    cx, cy, cz = -0.262, -0.300, 0.080
    hw, hh = 0.034, 0.050
    v0 = len(m.pos)
    # curved two-sided card: front and back grids share edge vertices by duplicating only the face sheet
    cols, rws = 4, 5
    front, back = [], []
    for j in range(rws + 1):
        t = j / float(rws)
        rf, rb = [], []
        for i in range(cols + 1):
            u = i / float(cols)
            x = cx + (u - 0.5) * 2 * hw
            y = cy + (t - 0.5) * 2 * hh
            z = cz + 0.006 * math.sin(math.pi * u) * math.sin(math.pi * t)
            rf.append(m.add_vert((x, y, z), uv('eyes', 0.02 + 0.96 * u, 0.02 + 0.96 * t), w))
            rb.append(m.add_vert((x, y, z - 0.0016), uv('eyes', 0.98 - 0.96 * u, 0.02 + 0.96 * t), w))
        front.append(rf)
        back.append(rb)
    for j in range(rws):
        for i in range(cols):
            m.add_quad(front[j][i], front[j][i + 1], front[j + 1][i + 1], front[j + 1][i])
            m.add_quad(back[j][i], back[j + 1][i], back[j + 1][i + 1], back[j][i + 1])
    v1 = len(m.pos)
    m.tag(v0, v1, 'card', 1.0)


def build_vesper_hex_p5(m, cfg):
    B = VESPER
    add_head_p3(m, B, VESPER_LOOK)
    add_vesper_hair(m, B)
    add_vesper_choker(m, B)
    add_vesper_body(m, B)
    for side in (1, -1):
        add_arm_p3(m, B, side, 'skin')
        add_hand_p3(m, side, cx=side * B.hand_cx, region='skin', hs=B.hand_s, curl_add=0.04)
        add_vesper_legs(m, B, side)
    add_vesper_card(m, B)


# ------------------------------------------------------------------ atlas
def _gloss_cloth(w, h, rgb, seed, streak=0.16, fade=0.10, hi=(150, 150, 190)):
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    rng = np.random.RandomState(seed)
    base = np.array(rgb, np.float32)[None, None, :] * np.ones((h, w, 1), np.float32)
    v = yy / max(1.0, h - 1.0)
    u = xx / max(1.0, w - 1.0)
    sheen = np.sin((u * 2.1 + v * 1.3) * math.pi + 0.6)
    hiw = np.clip(sheen, 0, 1) ** 5
    base = base * (1.0 + streak * hiw[..., None]) + np.array(hi, np.float32)[None, None, :] * (fade * hiw[..., None])
    base *= (0.93 + 0.09 * np.sin(v * 2.0 * math.pi + 0.3))[..., None]
    grain = rng.normal(0.0, 2.0, (h, w, 1))
    return np.clip(base + grain, 0, 255).astype(np.float32)


def paint_vesper_atlas(base, normal, defn=None):
    arr = np.array(base).copy()
    # satin violet corset top with subtle vertical boning panel shading
    top = _gloss_cloth(256, 256, (112, 52, 158), 901, streak=0.30, fade=0.22, hi=(196, 150, 240))
    yy, xx = np.mgrid[0:256, 0:256].astype(np.float32)
    panel = 0.5 + 0.5 * np.cos(xx * (2 * math.pi / 42.0))
    top *= (0.90 + 0.10 * panel)[..., None]
    _put(arr, REGIONS['hoodie'], top)
    # dark sheer-look tights, painted opaque: fine knit, vertical sheer highlight, back seam
    tights = _gloss_cloth(256, 256, (50, 42, 58), 903, streak=0.20, fade=0.14, hi=(150, 132, 164))
    ty, tx = np.mgrid[0:256, 0:256].astype(np.float32)
    thigh_light = np.exp(-(((tx / 256.0) - 0.72) / 0.16) ** 2)
    tights = tights * (0.94 + 0.22 * thigh_light[..., None])
    knit = (np.sin(tx * 0.9) * np.sin(ty * 0.9)) * 2.2
    tights = np.clip(tights + knit[..., None], 0, 255)
    _put(arr, REGIONS['denim'], tights)
    # black fitted shorts, stretch sheen with a centre seam
    shorts = _gloss_cloth(256, 192, (26, 22, 30), 905, streak=0.24, fade=0.16, hi=(124, 112, 148))
    _put(arr, REGIONS['leather'], shorts)
    # glossy black boot leather
    boot = _gloss_cloth(256, 128, (22, 18, 26), 907, streak=0.34, fade=0.24, hi=(170, 156, 190))
    _put(arr, REGIONS['shoe'], boot)
    # platform / heel tread rubber
    _put(arr, REGIONS['sole'], _cloth(256, 64, (30, 26, 34), 909, twill=0.0, tread=0.05))
    # silver piping / trim
    _put(arr, REGIONS['metal'], _cloth(256, 64, (214, 216, 228), 911, twill=0.0, sweep=0.07))
    # black hair underside with a violet sheen
    under = _cloth(256, 64, (24, 18, 30), 913, twill=0.0, sweep=0.08)
    uy, ux = np.mgrid[0:64, 0:256].astype(np.float32)
    stripe = 0.5 + 0.5 * np.sin(ux * (2 * math.pi / 8.0) + 2.0 * np.sin(uy * 0.12))
    under = under * (0.85 + 0.30 * stripe[..., None]) + np.array((70, 40, 100), np.float32)[None, None, :] * (0.22 * stripe[..., None] ** 2)
    _put(arr, REGIONS['rib'], under)
    # purple satin hip drape with a silver hem band
    drape = _gloss_cloth(256, 256, (92, 40, 142), 915, streak=0.26, fade=0.18, hi=(190, 144, 238))
    dy, dx = np.mgrid[0:256, 0:256].astype(np.float32)
    drape *= (0.86 + 0.16 * (dy / 255.0))[..., None]
    arr[768:1024, 256:512] = np.clip(drape, 0, 255)
    arr[768 + 236:768 + 252, 256:512] = (212, 214, 228)
    # skin
    _put(arr, REGIONS['skin'], _skin_tex(REGIONS['skin'], VESPER_LOOK['skin'], 917))
    # lavender bob hair with cool highlight strands
    hair = _cloth(256, 256, (150, 120, 206), 919, twill=0.0, sweep=0.10)
    hy, hx = np.mgrid[0:256, 0:256].astype(np.float32)
    strand = 0.5 + 0.5 * np.sin(hx * (2 * math.pi / 10.0) + 2.2 * np.sin(hy * 0.03 + 0.5))
    hair = hair * (0.82 + 0.28 * strand[..., None]) + np.array((214, 190, 250), np.float32)[None, None, :] * (0.26 * strand[..., None] ** 2)
    _put(arr, REGIONS['hair'], hair)
    # lace panel ('frame' sub-rect of metal): criss-cross silver laces over a black tongue with eyelets
    fx0, fy0, fx1, fy1 = FRAME_RECT
    fw, fh = fx1 - fx0, fy1 - fy0
    fy, fx = np.mgrid[0:fh, 0:fw].astype(np.float32)
    lace = np.zeros((fh, fw, 3), np.float32)
    lace[:] = (20, 16, 24)
    uu = fx / (fw - 1.0)
    vv = fy / (fh - 1.0)
    # two laces crossing at every repeat
    rep = 0.11
    d1 = np.abs(((vv - uu * 0.36) % rep) - rep * 0.5)
    d2 = np.abs(((vv + uu * 0.36) % rep) - rep * 0.5)
    w1 = np.exp(-(d1 / 0.011) ** 2)
    w2 = np.exp(-(d2 / 0.011) ** 2)
    band = np.clip(w1 + w2, 0, 1) * ((uu > 0.08) & (uu < 0.92))
    lace += band[..., None] * np.array((168, 170, 186), np.float32)[None, None, :]
    eye = np.exp(-(((uu - 0.10) ** 2 + (((vv * 9.0) % 1.0) - 0.5) ** 2 * 0.08) / 0.0016)) + np.exp(-(((uu - 0.90) ** 2 + (((vv * 9.0) % 1.0) - 0.5) ** 2 * 0.08) / 0.0016))
    lace += np.clip(eye, 0, 1)[..., None] * np.array((220, 222, 234), np.float32)[None, None, :] * 0.8
    arr[fy0:fy1, fx0:fx1] = np.clip(lace, 0, 255)
    # stage card ('eyes'): deep violet with a thin silver diamond border and silver diamond emblem
    ey0, ex0, ey1, ex1 = REGIONS['eyes']
    cw, ch = ex1 - ex0, ey1 - ey0
    cy, cx = np.mgrid[0:ch, 0:cw].astype(np.float32)
    cu = cx / (cw - 1.0)
    cv = cy / (ch - 1.0)
    card = np.zeros((ch, cw, 3), np.float32)
    card[:] = (74, 28, 124)
    card *= (0.82 + 0.30 * np.sin(cv * math.pi))[..., None]
    border = ((cu < 0.10) | (cu > 0.90) | (cv < 0.07) | (cv > 0.93))
    card[border] = (206, 208, 226)
    dia = np.abs(cu - 0.5) * 2.4 + np.abs(cv - 0.5)
    ring_d = np.exp(-((dia - 0.30) / 0.035) ** 2)
    card += ring_d[..., None] * np.array((224, 226, 240), np.float32)[None, None, :] * 0.9
    core = np.exp(-(dia / 0.10) ** 2)
    card += core[..., None] * np.array((214, 190, 250), np.float32)[None, None, :] * 0.7
    arr[ey0:ey1, ex0:ex1] = np.clip(card, 0, 255)
    bx0, by0, bx1, by1 = BROW_RECT
    arr[by0:by1, bx0:bx1] = (40, 30, 54)
    _put(arr, FACE_RECT, np.asarray(paint_face_decal(VESPER_LOOK, 512, 3)).astype(np.float32))
    for name in ('hoodie', 'denim', 'leather', 'shoe', 'sole', 'rib', 'metal', 'tank', 'skin'):
        rx0, ry0, rx1, ry1 = REGIONS[name]
        if rx0 >= 4:
            arr[ry0:ry1, rx0 - 4:rx0] = arr[ry0:ry1, rx0:rx0 + 4]
    narr = np.array(normal).copy()
    narr[0:512, 0:512] = (128, 128, 255)
    return Image.fromarray(arr), Image.fromarray(narr)
