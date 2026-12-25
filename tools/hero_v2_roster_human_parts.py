"""Garments, hair, headgear, faces and props for the human roster flyers.

Built on the Quaternius head + eyes + brows + hands, with custom low-poly
clothing and accessories on the 11-bone OUCH rig.  Every builder receives the
flyer definition from hero_v2_roster_defs.py so colours and patterns match the
painted atlas.
"""
import numpy as np

from hero_mesh import (
    PELVIS, TORSO, HEAD, ARM_UL, ARM_LL, ARM_UR, ARM_LR,
    THIGH_L, SHIN_L, THIGH_R, SHIN_R, blend,
)
from hero_v2_atlas import (
    uv, uv_body, uv_brow, uv_eye, uv_stubble, uv_frame, REGIONS,
)
from hero_v2_parts import (
    loft, ellipsoid_custom, tube, panel, box, disc, ring_tube, spike,
    clamp, smooth, w_torso_y, w_leg_y, w_arm_y, w_shoulder, w_neck_y,
)


def uv_skin(u, v):
    return uv('skin', u, 0.34 + 0.64 * v)


def _skin_uvf(u, v, ring=None, i=0):
    return uv_skin(u, 0.12 + 0.86 * v)


def _hair_uvf(u, v, ring=None, i=0):
    return uv('hair', u, v)


def _s(x, y, z, hx, hz):
    return (x * hx, y, z * hz)


# ------------------------------------------------------------------ weights
def _arm_weights(side):
    def w(y, x, z, u, v):
        if y > 0.30:
            return w_shoulder((x, y, z), side, 0.28, 0.82)
        return w_arm_y(y, side)
    return w


def _hand_w(side):
    return [(ARM_LL if side > 0 else ARM_LR, 1.0)]


def _foot_w(side):
    return [(SHIN_L if side > 0 else SHIN_R, 1.0)]


def _leg_w(side):
    def w(y, x, z, u, v):
        return w_leg_y(y, side)
    return w


def _head_w():
    return [(HEAD, 1.0)]


# ------------------------------------------------------------------ body pieces
def add_neck(mesh, cfg):
    tc = cfg['torso_xz']
    rings = [
        {'y': 0.375, 'rx': 0.068 * tc, 'rz': 0.062 * tc, 'cz': -0.012, 'w': w_neck_y(0.375)},
        {'y': 0.430, 'rx': 0.060 * tc, 'rz': 0.056 * tc, 'cz': -0.010, 'w': w_neck_y(0.430)},
        {'y': 0.490, 'rx': 0.056 * tc, 'rz': 0.054 * tc, 'cz': -0.006, 'w': w_neck_y(0.490)},
        {'y': 0.540, 'rx': 0.058 * tc, 'rz': 0.056 * tc, 'cz': -0.002, 'w': w_neck_y(0.540)},
        {'y': 0.590, 'rx': 0.066 * tc, 'rz': 0.064 * tc, 'cz': 0.004, 'w': w_neck_y(0.590)},
    ]
    loft(mesh, rings, 12, 'skin', weights=None, cap_bottom=True, cap_top=False, uv_fn=_skin_uvf)


def _torso_profile(cfg, hem=-0.02, scale=1.0, flare=0.0):
    tc = cfg['torso_xz'] * scale
    return [
        {'y': hem, 'rx': (0.190 + flare) * tc, 'rz': (0.130 + flare * 0.9) * tc, 'cz': -0.018},
        {'y': 0.055, 'rx': 0.190 * tc, 'rz': 0.130 * tc, 'cz': -0.018},
        {'y': 0.120, 'rx': 0.188 * tc, 'rz': 0.128 * tc, 'cz': -0.016},
        {'y': 0.240, 'rx': 0.198 * tc, 'rz': 0.134 * tc, 'cz': -0.014},
        {'y': 0.350, 'rx': 0.210 * tc, 'rz': 0.136 * tc, 'cz': -0.014},
        {'y': 0.430, 'rx': 0.200 * tc, 'rz': 0.126 * tc, 'cz': -0.014},
        {'y': 0.485, 'rx': 0.138 * tc, 'rz': 0.108 * tc, 'cz': -0.010},
        {'y': 0.520, 'rx': 0.082 * tc, 'rz': 0.082 * tc, 'cz': -0.004},
    ]


def add_torso_shell(mesh, cfg, region='hoodie', hem=-0.02, scale=1.0, flare=0.0,
                    gap=None, seg=16, cap_bottom=False, top_ring=None, u_scale=1.0,
                    superellipse=0.88, inner_region=None):
    rings = _torso_profile(cfg, hem=hem, scale=scale, flare=flare)
    if top_ring is not None:
        rings = rings[:top_ring + 1]
    out = []
    for r in rings:
        r = dict(r)
        r['w'] = w_torso_y(r['y'])
        if gap is not None:
            r['a0'] = gap
            r['a1'] = 2 * np.pi - gap
        out.append(r)
    fn = lambda u, v, r, i: uv(region, u * u_scale, v)
    if gap is None:
        loft(mesh, out, seg, region, weights=None, cap_bottom=cap_bottom, uv_fn=fn, superellipse=superellipse)
    else:
        loft(mesh, out, seg, region, weights=None, arc='ring', uv_fn=fn, superellipse=superellipse)
        if inner_region:
            inner = []
            for r in out:
                q = dict(r)
                q['rx'] = max(0.01, r['rx'] - 0.010)
                q['rz'] = max(0.01, r['rz'] - 0.010)
                q['a0'] = r['a0'] + 0.02
                q['a1'] = r['a1'] - 0.02
                inner.append(q)
            loft(mesh, inner, seg, inner_region, weights=None, arc='ring',
                 uv_fn=lambda u, v, r, i: uv(inner_region, u, v * 0.8), superellipse=superellipse)


def add_skirt_shell(mesh, cfg, region='hoodie', top_y=0.10, hem=-0.30, flare=0.05,
                    gap=None, seg=18, top_scale=1.0, bottom_scale=None, top_rx=None, top_rz=None):
    tc = cfg['torso_xz'] * top_scale
    if top_rx is None:
        top_rx = 0.186 * tc
    if top_rz is None:
        top_rz = 0.128 * tc
    n = 5
    rings = []
    for j in range(n + 1):
        t = j / n
        y = top_y + (hem - top_y) * t
        if bottom_scale is None:
            rx = top_rx + flare * t
            rz = top_rz + flare * 0.85 * t
        else:
            rx = top_rx * (1 + (bottom_scale - 1) * t)
            rz = top_rz * (1 + (bottom_scale - 1) * t)
        # Hips stay mostly with the pelvis; near the hem blend a little into thighs.
        p_th = smooth(0.05, -0.35, y) * 0.30
        w = blend((PELVIS, (1 - p_th) * 0.72), (TORSO, (1 - p_th) * 0.28),
                  (THIGH_L, p_th * 0.5), (THIGH_R, p_th * 0.5))
        r = {'y': y, 'rx': rx, 'rz': rz, 'cz': -0.016, 'w': w}
        if gap is not None:
            r['a0'] = gap
            r['a1'] = 2 * np.pi - gap
        rings.append(r)
    fn = lambda u, v, r, i: uv(region, u, 0.15 + 0.85 * v)
    if gap is None:
        loft(mesh, rings, seg, region, weights=None, uv_fn=fn, superellipse=0.90)
    else:
        loft(mesh, rings, seg, region, weights=None, arc='ring', uv_fn=fn, superellipse=0.90)


def add_collar(mesh, cfg, region='tank', point=0.085, spread=0.085, y=0.485, z=0.092):
    """Two pointed shirt collar leaves at the front of the neck."""
    tc = cfg['torso_xz']
    w = w_torso_y(y)
    for side in (1, -1):
        ax = side * 0.022 * tc
        bx = side * spread * tc
        corners = [
            (ax, y + 0.035, z * tc),
            (bx, y + 0.020, z * tc * 0.74),
            (side * (spread + 0.015) * tc, y - point * 0.45, z * tc * 0.98),
            (ax * 1.15, y - point, z * tc * 1.16),
        ]
        panel(mesh, corners, region, w, double=True)


def add_sleeve(mesh, side, cfg, region='hoodie', kind='long', scale=1.0, extra=0.0, cap=False):
    ac = cfg['arm_xz']
    sh = (side * 0.192, 0.398, 0.0)
    el = (side * 0.250, 0.130, 0.0)
    wr = (side * 0.250, -0.085, 0.0)
    if kind == 'none':
        return
    if kind == 'cast':
        pts = [sh, (side * 0.216, 0.290, 0.0), el, (side * 0.250, 0.020, 0.0), (side * 0.250, -0.085, 0.0)]
        rad = [0.064, 0.060, 0.054, 0.050, 0.046]
    elif kind == 'long':
        pts = [sh, (side * 0.216, 0.300, 0.0), (side * 0.240, 0.205, 0.0), el,
               (side * 0.250, 0.030, 0.0), wr]
        rad = [0.058, 0.056, 0.052, 0.048, 0.045, 0.042]
    else:  # short sleeve
        pts = [sh, (side * 0.212, 0.345, 0.0), (side * 0.232, 0.255, 0.0)]
        rad = [0.060, 0.058, 0.056]
    rad = [(r * ac + extra) * scale for r in rad]
    ws = []
    for p in pts:
        yy = p[1]
        if yy > 0.30:
            ws.append(w_shoulder(p, side, 0.26, 0.80))
        else:
            ws.append(w_arm_y(yy, side))
    tube(mesh, pts, rad, region, ws, seg=12, cap=True, outward=(side, 0, 0),
         uv_fn=lambda t, a: uv(region, a, 0.15 + 0.7 * t), u_scale=1.0)
    if cap:
        ellipsoid_custom(mesh, (side * 0.192, 0.404, 0.0), (0.056 * ac + extra, 0.046, 0.060 * ac + extra),
                         region, w_shoulder((side * 0.192, 0.404, 0.0), side, 0.30, 0.82),
                         lat_seg=6, lon_seg=10)


def add_arm_skin(mesh, side, cfg, region='skin', y_top=0.33, y_bot=-0.095):
    ac = cfg['arm_xz']
    def ax(y):
        if y >= 0.13:
            t = (0.425 - y) / (0.425 - 0.130)
            return side * (0.198 + (0.250 - 0.198) * max(0.0, min(1.0, t)))
        return side * 0.250
    ys = [y_top, y_top * 0.72 + 0.22 * 0.28 if y_top > 0.22 else 0.18, 0.13, 0.03, y_bot]
    ys = sorted(set([y_top, 0.30, 0.22, 0.13, 0.03, y_bot]), reverse=True)
    ys = [y for y in ys if y <= y_top + 1e-6]
    rad_map = {0.400: 0.060, 0.30: 0.057, 0.22: 0.052, 0.13: 0.047, 0.03: 0.043}
    pts = [(ax(y), y, 0.0) for y in ys]
    rad = []
    for y in ys:
        if y in rad_map:
            r = rad_map[y]
        elif y < 0.0:
            r = 0.040
        else:
            r = 0.047 + (y - 0.13) / 0.09 * 0.005
        rad.append(r * ac)
    ws = [w_shoulder(pts[i], side, 0.30, 0.82) if ys[i] > 0.32 else w_arm_y(ys[i], side) for i in range(len(ys))]
    tube(mesh, pts, rad, region, ws, seg=10, cap=True, outward=(side, 0, 0), uv_fn=_skin_uvf)


def add_leg_tube(mesh, side, cfg, region='denim', style='pants', scale=1.0, extra=0.0):
    lc = cfg['leg_xz']
    cx = side * 0.108
    if style == 'shorts':
        ys = [-0.02, -0.12, -0.25, -0.34]
        rs = [0.098, 0.096, 0.094, 0.094]
    elif style == 'leggings':
        ys = [-0.02, -0.20, -0.36, -0.48, -0.62, -0.78, -0.88]
        rs = [0.090, 0.082, 0.066, 0.057, 0.062, 0.048, 0.040]
    else:
        ys = [-0.02, -0.20, -0.36, -0.48, -0.62, -0.78, -0.88]
        rs = [0.100, 0.094, 0.078, 0.070, 0.074, 0.060, 0.052]
    pts = [(side * (0.100 if y > -0.35 else 0.108), y, 0.0) for y in ys]
    rad = [(r * lc + extra) * scale for r in rs]
    ws = [w_leg_y(y, side) for y in ys]
    tube(mesh, pts, rad, region, ws, seg=12, cap=(style != 'pants'), outward=(side, 0, 0),
         uv_fn=lambda t, a: uv(region, a, 0.05 + 0.9 * t))
    # Connect the top of the leg to the seat under the pelvis.
    if style in ('pants', 'leggings'):
        ellipsoid_custom(mesh, (side * 0.098, -0.055, -0.004), (0.096 * lc * scale + extra, 0.085, 0.104 * lc * scale + extra),
                         region, blend((PELVIS, 0.55), (THIGH_L if side > 0 else THIGH_R, 0.45)),
                         lat_seg=5, lon_seg=10, uv_fn=lambda u, v: uv(region, u, 0.1 + 0.4 * v))


def add_leg_skin(mesh, side, cfg, region='skin', y_top=-0.06, y_bot=-0.885, scale=1.0):
    lc = cfg['leg_xz']
    ys = [y_top, -0.30, -0.44, -0.48, -0.60, -0.72, -0.80, y_bot]
    ys = sorted(set([y for y in ys if y_bot <= y <= y_top]), reverse=True)
    rads = {-0.06: 0.090, -0.16: 0.086, -0.28: 0.078, -0.30: 0.076, -0.44: 0.060,
            -0.48: 0.058, -0.60: 0.064, -0.72: 0.054, -0.80: 0.044, -0.885: 0.038}
    xs = []
    rad = []
    for y in ys:
        xs.append(side * (0.100 if y > -0.35 else 0.108))
        r = rads.get(round(y, 3), 0.050)
        rad.append(r * lc * scale)
    ws = [w_leg_y(y, side) for y in ys]
    tube(mesh, [(xs[i], ys[i], 0.0) for i in range(len(ys))], rad, region, ws, seg=12, cap=True,
         outward=(side, 0, 0), uv_fn=_skin_uvf)


def add_shoe(mesh, side, cfg, style='sneakers'):
    lc = cfg['leg_xz']
    sh = SHIN_L if side > 0 else SHIN_R
    w = _foot_w(side)
    cx = side * 0.112
    if style == 'sandals':
        # Bare foot skin + sole + straps.
        ellipsoid_custom(mesh, (cx, -0.905, 0.052), (0.064 * lc, 0.042, 0.130), 'skin', w,
                         lat_seg=6, lon_seg=12, uv_fn=_skin_uvf)
        box(mesh, (cx, -0.950, 0.055), (0.132, 0.018, 0.280), 'sole', w)
        for z in (-0.035, 0.045, 0.115):
            ring_pts = [(cx - 0.068, -0.915, z), (cx, -0.878, z + 0.012), (cx + 0.068, -0.915, z)]
            tube(mesh, ring_pts, 0.012, 'shoe', w, seg=6, cap=True, outward=(0, 1, 0))
        # ankle strap
        ring_tube(mesh, (cx, -0.862, 0.0), 0.050 * lc, 0.010, 'shoe', w, axis='y', seg=12, tube_seg=5)
        return
    if style == 'clogs':
        ellipsoid_custom(mesh, (cx, -0.902, 0.050), (0.070 * lc, 0.046, 0.128), 'shoe', w,
                         lat_seg=6, lon_seg=12, uv_fn=lambda u, v: uv('shoe', u, v))
        box(mesh, (cx, -0.946, 0.052), (0.146, 0.024, 0.278), 'sole', w)
        # ventilation holes
        for z in (0.02, 0.065, 0.11):
            ellipsoid_custom(mesh, (cx, -0.875, z), (0.028, 0.008, 0.014), 'frame', w, lat_seg=3, lon_seg=8)
        return
    if style == 'slippers':
        ellipsoid_custom(mesh, (cx, -0.915, 0.050), (0.070 * lc, 0.040, 0.132), 'sole', w,
                         lat_seg=6, lon_seg=12, uv_fn=lambda u, v: uv('sole', u, v))
        ellipsoid_custom(mesh, (cx, -0.892, 0.082), (0.062 * lc, 0.030, 0.062), 'shoe', w,
                         lat_seg=5, lon_seg=10, uv_fn=lambda u, v: uv('shoe', u, v))
        return
    # Closed shoes and boots share the foot body and sole.
    boot_top = {'tall_boots': -0.43, 'work_boots': -0.55, 'combat_boots': -0.52,
                'racing_boots': -0.50}.get(style)
    ellipsoid_custom(mesh, (cx, -0.902, 0.050), (0.070 * lc, 0.048, 0.132), 'shoe', w,
                     lat_seg=6, lon_seg=12, uv_fn=lambda u, v: uv('shoe', u, v))
    # toe cap and heel counter for sturdy shoes
    ellipsoid_custom(mesh, (cx, -0.918, 0.150), (0.060 * lc, 0.028, 0.048), 'sole' if style in ('work_boots', 'combat_boots') else 'shoe', w,
                     lat_seg=4, lon_seg=10, uv_fn=lambda u, v: uv('sole', u, v))
    box(mesh, (cx, -0.947, 0.055), (0.146, 0.024, 0.286), 'sole', w)
    ellipsoid_custom(mesh, (cx, -0.930, -0.055), (0.060 * lc, 0.030, 0.040), 'sole', w, lat_seg=4, lon_seg=8)
    if style == 'dress_shoes':
        # low polished shoe with a simple vamp
        ellipsoid_custom(mesh, (cx, -0.880, 0.045), (0.062 * lc, 0.034, 0.078), 'shoe', w, lat_seg=5, lon_seg=10)
        ellipsoid_custom(mesh, (cx, -0.892, 0.132), (0.050 * lc, 0.022, 0.045), 'shoe', w, lat_seg=4, lon_seg=10)
        for z in (0.02, 0.06):
            tube(mesh, [(cx - 0.03, -0.858, z), (cx, -0.848, z + 0.012), (cx + 0.03, -0.858, z)],
                 0.006, 'frame', w, seg=5, cap=True, outward=(0, 1, 0))
        return
    if boot_top is not None:
        lc_scale = 1.0
        ys = sorted(set([boot_top, boot_top + 0.13, -0.62, -0.72, -0.84, -0.90]), reverse=True)
        pts = [(side * (0.110 if y < -0.70 else 0.108), y, 0.0) for y in ys]
        rad = []
        for y in ys:
            t = (boot_top - y) / max(0.01, (boot_top + 0.90))
            rad.append((0.076 - 0.020 * t) * lc)
        rad = [(r * lc if False else r) for r in rad]
        ws = [w_leg_y(y, side) if y > -0.80 else w for y in ys]
        tube(mesh, pts, rad, 'shoe', ws, seg=12, cap=True, outward=(side, 0, 0),
             uv_fn=lambda t, a: uv('shoe', a, 0.2 + 0.7 * t))
        # cuff
        ellipsoid_custom(mesh, (side * 0.108, boot_top + 0.01, 0.0), (0.082 * lc, 0.024, 0.082 * lc),
                         'leather' if style in ('work_boots', 'combat_boots', 'racing_boots') else 'rib', w_leg_y(boot_top, side),
                         lat_seg=4, lon_seg=10)
        if style in ('combat_boots', 'work_boots', 'racing_boots'):
            for by in (boot_top + 0.08, boot_top + 0.18):
                ring_tube(mesh, (side * 0.108, by, 0.0), 0.070 * lc, 0.008, 'frame', w_leg_y(by, side), axis='y', seg=12, tube_seg=4)
    else:
        # sneaker collar and tongue
        ellipsoid_custom(mesh, (cx, -0.868, 0.005), (0.058 * lc, 0.028, 0.070), 'rib', w, lat_seg=4, lon_seg=10)
        ellipsoid_custom(mesh, (cx, -0.868, 0.075), (0.040 * lc, 0.030, 0.042), 'tank', w, lat_seg=4, lon_seg=8)


def add_pelvis_piece(mesh, cfg, region='denim', style='pants', waist=0.065):
    """Seat / waistband connecting the legs and closing the hips."""
    tc = cfg['torso_xz']
    wb = w_torso_y(waist)
    rings = [
        {'y': waist + 0.025, 'rx': 0.180 * tc, 'rz': 0.124 * tc, 'cz': -0.016, 'w': w_torso_y(waist + 0.025)},
        {'y': waist, 'rx': 0.194 * tc, 'rz': 0.134 * tc, 'cz': -0.016, 'w': wb},
        {'y': -0.035, 'rx': 0.192 * tc, 'rz': 0.138 * tc, 'cz': -0.014, 'w': blend((PELVIS, 0.8), (TORSO, 0.2))},
        {'y': -0.095, 'rx': 0.180 * tc, 'rz': 0.132 * tc, 'cz': -0.012, 'w': [(PELVIS, 1.0)]},
    ]
    if style == 'shorts':
        rings.append({'y': -0.150, 'rx': 0.166 * tc, 'rz': 0.124 * tc, 'cz': -0.010, 'w': [(PELVIS, 1.0)]})
    loft(mesh, rings, 16, region, weights=None, cap_bottom=False, cap_top=False,
         uv_fn=lambda u, v, r, i: uv(region, u, 0.1 + 0.6 * v), superellipse=0.88)


def add_belt(mesh, cfg, region='leather', y=0.075, radius_scale=1.0, buckle='metal'):
    tc = cfg['torso_xz'] * radius_scale
    w = blend((PELVIS, 0.65), (TORSO, 0.35))
    rings = [
        {'y': y + 0.022, 'rx': 0.198 * tc, 'rz': 0.138 * tc, 'cz': -0.016, 'w': w},
        {'y': y - 0.022, 'rx': 0.196 * tc, 'rz': 0.136 * tc, 'cz': -0.016, 'w': w},
    ]
    loft(mesh, rings, 18, region, weights=None, uv_fn=lambda u, v, r, i: uv(region, u, 0.6 + 0.3 * v), superellipse=0.86)
    if buckle:
        box(mesh, (0.0, y, 0.138 * tc), (0.060, 0.052, 0.018), buckle, w)


# ------------------------------------------------------------------ hair
def _hair_cap(mesh, cfg, low=0.655, top=0.835, opening=1.05, region='hair', uvfn=None,
              scale=1.0, bulge=1.0):
    hx = cfg.get('head_x', 1.0)
    hz = cfg.get('head_z', 1.0)
    hx2 = hx * scale
    hz2 = hz * scale
    w = _head_w()
    fn = uvfn if uvfn is not None else (lambda u, v: uv(region, u, v))
    specs = [
        (low - 0.010, 0.092, 0.096, opening * 1.22, 'half'),
        (0.678, 0.103, 0.108, opening * 1.08, 'half'),
        (0.706, 0.111, 0.116, opening * 0.78, 'half'),
        (0.735, 0.115 * bulge, 0.120 * bulge, opening * 0.42, 'half'),
        (0.768, 0.112 * bulge, 0.118 * bulge, 0.0, 'full'),
        (0.800, 0.100 * bulge, 0.106 * bulge, 0.0, 'full'),
        (0.826, 0.072 * bulge, 0.080 * bulge, 0.0, 'full'),
        (top + 0.006, 0.030 * bulge, 0.036 * bulge, 0.0, 'full'),
    ]
    idx = []
    for j, (y, rx, rz, a0, kind) in enumerate(specs):
        n = 33
        ids = []
        if kind == 'half':
            a1 = 2 * np.pi - a0
        else:
            a1 = 2 * np.pi
        for i in range(n):
            u = i / (n - 1)
            a = a0 + (a1 - a0) * u
            x = rx * hx2 * np.sin(a)
            z = (-0.010 + rz * np.cos(a)) * hz2
            ids.append(mesh.add_vert((x, y, z), fn(u * 0.98, j / (len(specs) - 1)), w))
        idx.append(ids)
    for j in range(len(idx) - 1):
        lo, hi = idx[j], idx[j + 1]
        for i in range(len(lo) - 1):
            mesh.add_quad(lo[i], lo[i + 1], hi[i + 1], hi[i])


def _locks(mesh, pts_list, rad_list, region='hair', w=None, seg=8, side_out=None):
    w = w or _head_w()
    for k in range(len(pts_list)):
        tube(mesh, pts_list[k], rad_list[k], region, w, seg=seg, cap=True,
             outward=side_out[k] if side_out else None,
             uv_fn=lambda t, a: uv(region, a, 0.1 + 0.8 * t))


def add_hair(mesh, cfg, style):
    hx = cfg.get('head_x', 1.0)
    hz = cfg.get('head_z', 1.0)
    w = _head_w()

    def P(x, y, z):
        return (x * hx, y, z * hz)

    if style in ('combed', 'sidepart', 'hero', 'quiff', 'wavy', 'shag'):
        _hair_cap(mesh, cfg, low=0.658, top=0.834, opening=1.08, bulge=1.02 if style == 'shag' else 1.0)
    elif style == 'bun':
        _hair_cap(mesh, cfg, low=0.66, top=0.828, opening=1.12)
        # high bun at the back of the crown
        ellipsoid_custom(mesh, P(0.0, 0.832, -0.070), (0.060, 0.055, 0.056), 'hair', w, lat_seg=7, lon_seg=12,
                         uv_fn=lambda u, v: uv('hair', u, v))
        ellipsoid_custom(mesh, P(0.0, 0.806, -0.048), (0.064, 0.030, 0.050), 'hair', w, lat_seg=5, lon_seg=12)
        # side framing strands
        for side in (1, -1):
            tube(mesh, [P(side * 0.092, 0.748, 0.040), P(side * 0.104, 0.712, 0.060), P(side * 0.100, 0.676, 0.052)],
                 [0.012, 0.011, 0.006], 'hair', w, seg=7, cap=True, outward=(side, 0, 0))
    elif style == 'buzz':
        _hair_cap(mesh, cfg, low=0.662, top=0.826, opening=1.20, region='skin', uvfn=lambda u, v: uv_stubble(u, v * 0.98), scale=0.985)
    elif style == 'curly':
        _hair_cap(mesh, cfg, low=0.65, top=0.836, opening=1.05, scale=1.02)
        curls = [
            (0.0, 0.848, -0.012, 0.068), (0.048, 0.836, 0.028, 0.048), (-0.048, 0.836, 0.028, 0.048),
            (0.074, 0.808, -0.022, 0.046), (-0.074, 0.808, -0.022, 0.046),
            (0.018, 0.828, 0.060, 0.042), (-0.030, 0.824, 0.058, 0.042),
            (0.0, 0.802, -0.086, 0.056), (0.060, 0.782, -0.078, 0.048), (-0.060, 0.782, -0.078, 0.048),
            (0.094, 0.752, -0.020, 0.036), (-0.094, 0.752, -0.020, 0.036),
            (0.090, 0.710, 0.004, 0.028), (-0.090, 0.710, 0.004, 0.028),
            (0.0, 0.760, 0.086, 0.034), (0.040, 0.774, 0.074, 0.034), (-0.040, 0.774, 0.074, 0.034),
            (0.0, 0.722, -0.098, 0.040), (0.070, 0.742, 0.036, 0.032), (-0.070, 0.742, 0.036, 0.032),
        ]
        for x, y, z, r in curls:
            ellipsoid_custom(mesh, P(x, y, z), (r, r * 0.92, r), 'hair', w, lat_seg=4, lon_seg=8,
                             uv_fn=lambda u, v: uv('hair', u, v))
    elif style == 'ponytail':
        _hair_cap(mesh, cfg, low=0.66, top=0.832, opening=1.12, scale=0.99)
        # slicked crown and a high swinging ponytail
        tube(mesh, [P(0.0, 0.812, -0.060), P(0.0, 0.840, -0.110), P(0.0, 0.800, -0.165),
                    P(0.0, 0.710, -0.190), P(0.0, 0.600, -0.182), P(0.0, 0.500, -0.150)],
             [0.034, 0.048, 0.052, 0.050, 0.040, 0.016], 'hair', w, seg=10, cap=True, outward=(0, 0, -1),
             uv_fn=lambda t, a: uv('hair', a, 0.05 + 0.9 * t))
        ring_tube(mesh, P(0.0, 0.822, -0.082), 0.038, 0.008, 'rib', w, axis='x', seg=10, tube_seg=5)
        for side in (1, -1):
            tube(mesh, [P(side * 0.094, 0.752, 0.040), P(side * 0.104, 0.700, 0.058), P(side * 0.100, 0.650, 0.050)],
                 [0.011, 0.010, 0.005], 'hair', w, seg=7, cap=True, outward=(side, 0, 0))
    elif style == 'long':
        _hair_cap(mesh, cfg, low=0.655, top=0.834, opening=1.02)
        # center-parted fringe sweeping to each side
        for side in (1, -1):
            _locks(mesh, [[P(side * 0.020, 0.800, 0.066), P(side * 0.060, 0.778, 0.092),
                           P(side * 0.096, 0.742, 0.090), P(side * 0.108, 0.700, 0.070)]],
                   [[0.014, 0.016, 0.014, 0.007]], seg=8)
            # long side curtains framing the face and falling onto the chest
            _locks(mesh, [[P(side * 0.098, 0.742, 0.038), P(side * 0.116, 0.690, 0.050),
                           P(side * 0.120, 0.620, 0.060), P(side * 0.112, 0.540, 0.070),
                           P(side * 0.100, 0.460, 0.060)]],
                   [[0.022, 0.024, 0.024, 0.022, 0.010]], seg=8, side_out=(side, 0, 0))
            # side-back locks
            _locks(mesh, [[P(side * 0.090, 0.720, -0.060), P(side * 0.104, 0.640, -0.090),
                           P(side * 0.100, 0.540, -0.106), P(side * 0.088, 0.440, -0.100)]],
                   [[0.026, 0.030, 0.028, 0.012]], seg=8, side_out=(side, 0, 0))
        # back sheet of hair
        rings = []
        for y, rx, rz, zc in ((0.74, 0.098, 0.040, -0.105), (0.64, 0.108, 0.042, -0.112),
                              (0.54, 0.100, 0.038, -0.112), (0.44, 0.082, 0.028, -0.106)):
            rings.append({'y': y, 'cx': 0.0, 'cz': zc, 'rx': rx * hx, 'rz': rz * hz, 'w': w})
        loft(mesh, rings, 12, 'hair', weights=None, uv_fn=lambda u, v, r, i: uv('hair', u, 0.2 + 0.7 * v), superellipse=0.9)
    elif style == 'wavy':
        _hair_cap(mesh, cfg, low=0.655, top=0.834, opening=1.06)
        for side in (1, -1):
            _locks(mesh, [[P(side * 0.070, 0.790, 0.062), P(side * 0.102, 0.750, 0.058),
                           P(side * 0.110, 0.700, 0.048), P(side * 0.108, 0.650, 0.034)]],
                   [[0.018, 0.020, 0.018, 0.010]], seg=8)
            _locks(mesh, [[P(side * 0.096, 0.730, 0.020), P(side * 0.114, 0.660, 0.010),
                           P(side * 0.112, 0.590, 0.000), P(side * 0.100, 0.530, -0.020)]],
                   [[0.024, 0.026, 0.024, 0.012]], seg=8, side_out=(side, 0, 0))
            _locks(mesh, [[P(side * 0.080, 0.720, -0.060), P(side * 0.096, 0.650, -0.092),
                           P(side * 0.090, 0.570, -0.104), P(side * 0.080, 0.510, -0.096)]],
                   [[0.026, 0.028, 0.026, 0.012]], seg=8, side_out=(side, 0, 0))
        ellipsoid_custom(mesh, P(0.0, 0.64, -0.100), (0.092 * hx, 0.100, 0.040 * hz), 'hair', w, lat_seg=6, lon_seg=12)

    if style in ('combed', 'sidepart'):
        part = 1 if style == 'combed' else -1
        # swept top with a clear side part and a short fringe
        _locks(mesh, [[P(part * 0.052, 0.812, 0.038), P(part * 0.022, 0.806, 0.070),
                       P(-part * 0.024, 0.782, 0.094), P(-part * 0.066, 0.752, 0.092),
                       P(-part * 0.094, 0.722, 0.074)]],
               [[0.016, 0.020, 0.019, 0.015, 0.007]], seg=8)
        _locks(mesh, [[P(part * 0.060, 0.822, 0.018), P(part * 0.020, 0.836, 0.020),
                       P(-part * 0.034, 0.820, 0.038), P(-part * 0.082, 0.788, 0.044)]],
               [[0.016, 0.018, 0.016, 0.007]], seg=8)
        for side in (1, -1):
            _locks(mesh, [[P(side * 0.098, 0.748, 0.035), P(side * 0.108, 0.712, 0.020),
                           P(side * 0.102, 0.680, 0.014), P(side * 0.098, 0.655, 0.012)]],
                   [[0.016, 0.015, 0.010, 0.004]], seg=7, side_out=(side, 0, 0))
        if style == 'sidepart':
            # slightly busier grey-brown crown
            _locks(mesh, [[P(-part * 0.040, 0.824, 0.000), P(-part * 0.070, 0.804, -0.036),
                           P(-part * 0.086, 0.774, -0.060)]],
                   [[0.018, 0.018, 0.008]], seg=8)
    elif style == 'shag':
        # messy layered locks falling over the forehead, temples and nape
        _locks(mesh, [[P(0.030, 0.808, 0.056), P(-0.004, 0.792, 0.086), P(-0.046, 0.762, 0.100),
                       P(-0.084, 0.730, 0.088)]],
               [[0.017, 0.019, 0.017, 0.007]], seg=8)
        _locks(mesh, [[P(-0.036, 0.816, 0.044), P(0.006, 0.804, 0.080), P(0.048, 0.776, 0.096),
                       P(0.086, 0.742, 0.076)]],
               [[0.016, 0.018, 0.016, 0.007]], seg=8)
        _locks(mesh, [[P(0.014, 0.828, 0.020), P(-0.020, 0.842, -0.010), P(-0.060, 0.822, -0.040)]],
               [[0.016, 0.018, 0.008]], seg=8)
        for side in (1, -1):
            _locks(mesh, [[P(side * 0.086, 0.770, 0.042), P(side * 0.106, 0.734, 0.048),
                           P(side * 0.112, 0.692, 0.036), P(side * 0.102, 0.650, 0.026)]],
                   [[0.018, 0.018, 0.014, 0.006]], seg=7, side_out=(side, 0, 0))
            _locks(mesh, [[P(side * 0.080, 0.720, -0.060), P(side * 0.100, 0.680, -0.086),
                           P(side * 0.096, 0.636, -0.088), P(side * 0.088, 0.596, -0.076)]],
                   [[0.020, 0.020, 0.016, 0.007]], seg=7, side_out=(side, 0, 0))
    elif style == 'hero':
        # swept blond fringe, short at the sides
        _locks(mesh, [[P(-0.070, 0.782, 0.060), P(-0.030, 0.802, 0.078), P(0.024, 0.800, 0.088),
                       P(0.072, 0.770, 0.080), P(0.096, 0.735, 0.062)]],
               [[0.010, 0.017, 0.018, 0.015, 0.006]], seg=8)
        _locks(mesh, [[P(-0.040, 0.812, 0.040), P(0.020, 0.818, 0.056), P(0.070, 0.790, 0.056),
                       P(0.100, 0.755, 0.036)]],
               [[0.012, 0.016, 0.015, 0.006]], seg=8)
        for side in (1, -1):
            _locks(mesh, [[P(side * 0.098, 0.752, 0.038), P(side * 0.108, 0.714, 0.030),
                           P(side * 0.104, 0.678, 0.022)]],
                   [[0.014, 0.012, 0.005]], seg=7, side_out=(side, 0, 0))
    elif style == 'quiff':
        # tall swept-up front quiff
        _locks(mesh, [[P(-0.062, 0.790, 0.058), P(-0.024, 0.826, 0.082), P(0.028, 0.836, 0.082),
                       P(0.074, 0.802, 0.060)]],
               [[0.013, 0.024, 0.026, 0.012]], seg=9)
        _locks(mesh, [[P(-0.040, 0.810, 0.036), P(0.006, 0.850, 0.058), P(0.052, 0.840, 0.050),
                       P(0.084, 0.802, 0.034)]],
               [[0.014, 0.022, 0.022, 0.010]], seg=9)
        _locks(mesh, [[P(0.010, 0.822, 0.012), P(0.026, 0.852, 0.022), P(0.060, 0.828, 0.010)]],
               [[0.015, 0.018, 0.008]], seg=8)
        for side in (1, -1):
            _locks(mesh, [[P(side * 0.098, 0.752, 0.032), P(side * 0.106, 0.714, 0.022),
                           P(side * 0.100, 0.680, 0.016)]],
                   [[0.014, 0.011, 0.005]], seg=7, side_out=(side, 0, 0))
    elif style == 'none':
        pass

    # Phase 05: fitted sideburns, nape closure and style-specific root strands.
    from hero_phase5 import ps2_hair_finish
    ps2_hair_finish(mesh, cfg, style)


# ------------------------------------------------------------------ headgear
def add_glasses(mesh, cfg, style='round'):
    hx = cfg.get('head_x', 1.0)
    hz = cfg.get('head_z', 1.0)
    w = _head_w()
    y = 0.641
    z = 0.132 * (hz / 0.92)
    r = 0.0245 * (hx / 0.94)
    for side in (1, -1):
        cx = side * 0.030 * hx
        if style == 'round':
            ring_tube(mesh, (cx, y, z), r * 1.04, 0.0030, 'frame', w, axis='z', seg=24, tube_seg=5)
            disc(mesh, (cx, y, z - 0.001), r * 0.94, 'eyes', w, seg=20, axis='z', glass=True)
        else:  # sunglasses
            disc(mesh, (cx, y, z), r * 1.08, 'frame', w, seg=18, axis='z')
            ring_tube(mesh, (cx, y, z + 0.001), r * 1.10, 0.0040, 'frame', w, axis='z', seg=20, tube_seg=5)
            # top brow bar
            tube(mesh, [(cx - r * 1.0, y + r * 0.72, z), (cx + r * 1.0, y + r * 0.72, z)],
                 0.0042, 'frame', w, seg=5, cap=True, outward=(0, 0, 1))
        tube(mesh, [(side * (0.030 * hx + r), y + 0.002, z),
                    (side * 0.080 * hx, y + 0.004, 0.074 * hz),
                    (side * 0.100 * hx, y + 0.004, 0.022 * hz),
                    (side * 0.100 * hx, y - 0.014, -0.006 * hz)],
             0.0034 if style == 'round' else 0.0042, 'frame', w, seg=6, cap=True, outward=(side, 0, 0))
    tube(mesh, [(-0.008 * hx, y + 0.004, z), (0.0, y + 0.009, z + 0.002), (0.008 * hx, y + 0.004, z)],
         0.0030, 'frame', w, seg=6, cap=True, outward=(0, 0, 1))


def add_nurse_cap(mesh, cfg):
    hx = cfg.get('head_x', 1.0)
    hz = cfg.get('head_z', 1.0)
    w = _head_w()
    rings = [
        {'y': 0.768, 'cx': 0.0, 'cz': 0.018 * hz, 'rx': 0.084 * hx, 'rz': 0.088 * hz, 'w': w},
        {'y': 0.800, 'cx': 0.0, 'cz': 0.020 * hz, 'rx': 0.092 * hx, 'rz': 0.092 * hz, 'w': w},
        {'y': 0.836, 'cx': 0.0, 'cz': 0.014 * hz, 'rx': 0.074 * hx, 'rz': 0.076 * hz, 'w': w},
        {'y': 0.856, 'cx': 0.0, 'cz': 0.006 * hz, 'rx': 0.048 * hx, 'rz': 0.050 * hz, 'w': w},
    ]
    # open front arc (a0/a1) so the cap sits above the forehead, not over the face
    for r in rings:
        r['a0'] = 1.10
        r['a1'] = 2 * np.pi - 1.10
    loft(mesh, rings, 18, 'hoodie', weights=None, arc='ring', superellipse=0.90,
         uv_fn=lambda u, v, r, i: uv('hoodie', u, v))
    # band and red cross on the front panel
    front_z = 0.092 * hz
    box(mesh, (0.0, 0.792, front_z), (0.030, 0.080, 0.010), 'rib', w)
    box(mesh, (0.0, 0.792, front_z + 0.002), (0.074, 0.028, 0.010), 'rib', w)
    # folded brim band
    ellipsoid_custom(mesh, (0.0, 0.770, 0.014 * hz), (0.090 * hx, 0.012, 0.094 * hz), 'hoodie', w, lat_seg=4, lon_seg=14)


def add_head_bandage(mesh, cfg):
    hx = cfg.get('head_x', 1.0)
    hz = cfg.get('head_z', 1.0)
    w = _head_w()
    # wrap above the brows and around the back
    for k, (y, tilt) in enumerate(((0.752, 0.0), (0.772, 0.004), (0.792, 0.008))):
        rings = [
            {'y': y - 0.012, 'cx': 0.0, 'cz': -0.004 * hz, 'rx': 0.108 * hx, 'rz': 0.116 * hz, 'w': w},
            {'y': y + 0.012, 'cx': 0.0, 'cz': -0.004 * hz, 'rx': 0.104 * hx, 'rz': 0.112 * hz, 'w': w},
        ]
        for r in rings:
            r['a0'] = 0.95
            r['a1'] = 2 * np.pi - 0.95
        loft(mesh, rings, 18, 'tank', weights=None, arc='ring',
             uv_fn=lambda u, v, r, i: uv('tank', u, (v + k * 0.27) % 1.0))
    # knot tails at the back
    tube(mesh, [(0.06, 0.76, -0.09), (0.09, 0.72, -0.11), (0.10, 0.67, -0.10)], [0.012, 0.011, 0.006],
         'tank', w, seg=7, cap=True, outward=(1, 0, 0))


def add_hero_cap(mesh, cfg):
    hx = cfg.get('head_x', 1.0)
    hz = cfg.get('head_z', 1.0)
    w = _head_w()
    # green cap sitting on the crown with a short front peak
    rings = [
        {'y': 0.772, 'cx': 0.0, 'cz': -0.006 * hz, 'rx': 0.100 * hx, 'rz': 0.110 * hz, 'w': w},
        {'y': 0.802, 'cx': 0.0, 'cz': -0.008 * hz, 'rx': 0.108 * hx, 'rz': 0.118 * hz, 'w': w},
        {'y': 0.840, 'cx': 0.0, 'cz': -0.008 * hz, 'rx': 0.098 * hx, 'rz': 0.106 * hz, 'w': w},
        {'y': 0.868, 'cx': 0.0, 'cz': -0.010 * hz, 'rx': 0.066 * hx, 'rz': 0.072 * hz, 'w': w},
        {'y': 0.884, 'cx': 0.0, 'cz': -0.012 * hz, 'rx': 0.030 * hx, 'rz': 0.034 * hz, 'w': w},
    ]
    loft(mesh, rings, 18, 'hoodie', weights=None, cap_top=True, superellipse=0.90,
         uv_fn=lambda u, v, r, i: uv('hoodie', u, v))
    # gold band
    band = [
        {'y': 0.766, 'cx': 0.0, 'cz': -0.006 * hz, 'rx': 0.102 * hx, 'rz': 0.114 * hz, 'w': w},
        {'y': 0.784, 'cx': 0.0, 'cz': -0.006 * hz, 'rx': 0.106 * hx, 'rz': 0.116 * hz, 'w': w},
    ]
    loft(mesh, band, 18, 'rib', weights=None, superellipse=0.90)
    # front peak
    peak = [
        (0.0, 0.770, 0.104 * hz), (0.050 * hx, 0.772, 0.090 * hz),
        (0.050 * hx, 0.752, 0.150 * hz), (0.0, 0.750, 0.168 * hz),
        (-0.050 * hx, 0.752, 0.150 * hz), (-0.050 * hx, 0.772, 0.090 * hz),
    ]
    # simple curved peak as two quads
    panel(mesh, [peak[0], peak[1], peak[2], peak[3]], 'hoodie', w, double=True)
    panel(mesh, [peak[0], peak[3], peak[4], peak[5]], 'hoodie', w, double=True)
    # long floppy tail down the back
    tube(mesh, [(0.0, 0.872, -0.104 * hz), (0.0, 0.840, -0.158 * hz), (0.0, 0.780, -0.188 * hz),
                (0.0, 0.700, -0.182 * hz), (0.0, 0.620, -0.160 * hz)],
         [0.024, 0.034, 0.034, 0.026, 0.010], 'hoodie', w, seg=10, cap=True, outward=(0, 0, -1),
         uv_fn=lambda t, a: uv('hoodie', a, 0.2 + 0.7 * t))
    # small gold brooch
    ellipsoid_custom(mesh, (0.0, 0.770, 0.112 * hz), (0.014, 0.012, 0.008), 'metal', w, lat_seg=4, lon_seg=8)


def add_tricorn(mesh, cfg):
    hx = cfg.get('head_x', 1.0)
    hz = cfg.get('head_z', 1.0)
    w = _head_w()
    y0 = 0.790
    # crown
    rings = [
        {'y': y0, 'cx': 0.0, 'cz': -0.004 * hz, 'rx': 0.104 * hx, 'rz': 0.112 * hz, 'w': w},
        {'y': y0 + 0.055, 'cx': 0.0, 'cz': -0.006 * hz, 'rx': 0.108 * hx, 'rz': 0.116 * hz, 'w': w},
        {'y': y0 + 0.105, 'cx': 0.0, 'cz': -0.008 * hz, 'rx': 0.096 * hx, 'rz': 0.104 * hz, 'w': w},
        {'y': y0 + 0.130, 'cx': 0.0, 'cz': -0.008 * hz, 'rx': 0.060 * hx, 'rz': 0.070 * hz, 'w': w},
    ]
    loft(mesh, rings, 18, 'frame', weights=None, cap_top=True, superellipse=0.86,
         uv_fn=lambda u, v, r, i: uv('frame', u, v))
    # broad brim raising into three cocked corners: front, back-left, back-right
    for a_center, span in ((0.0, 1.15), (2.10, 1.20), (-2.10, 1.20)):
        n = 9
        inner_pts = []
        outer_pts = []
        for i in range(n):
            a = a_center - span / 2 + span * i / (n - 1)
            lift = np.sin(np.pi * i / (n - 1))
            inner_pts.append((0.104 * hx * np.sin(a), y0 + 0.004 * lift, -0.004 * hz + 0.112 * hz * np.cos(a)))
            r_out = 0.195 if abs(a_center) < 0.1 else 0.175
            outer_pts.append((r_out * hx * np.sin(a), y0 + 0.018 + 0.070 * lift,
                              -0.004 * hz + (r_out * 0.92) * hz * np.cos(a)))
        for i in range(n - 1):
            panel(mesh, [inner_pts[i], outer_pts[i], outer_pts[i + 1], inner_pts[i + 1]],
                  'frame', w, double=True)
        # gold trim following the outer edge
        tube(mesh, outer_pts, 0.0065, 'metal', w, seg=5, cap=True)
    # gold hat band
    band = [
        {'y': y0 + 0.012, 'cx': 0.0, 'cz': -0.004 * hz, 'rx': 0.108 * hx, 'rz': 0.116 * hz, 'w': w},
        {'y': y0 + 0.034, 'cx': 0.0, 'cz': -0.004 * hz, 'rx': 0.110 * hx, 'rz': 0.118 * hz, 'w': w},
    ]
    loft(mesh, band, 18, 'metal', weights=None, superellipse=0.86)


def add_eyepatch(mesh, cfg):
    hx = cfg.get('head_x', 1.0)
    hz = cfg.get('head_z', 1.0)
    w = _head_w()
    cx = -0.031 * hx
    y = 0.641
    z = 0.136 * hz
    disc(mesh, (cx, y, z), 0.026 * (hx / 0.94), 'frame', w, seg=16, axis='z')
    ring_tube(mesh, (cx, y, z + 0.001), 0.026 * (hx / 0.94), 0.003, 'metal', w, axis='z', seg=16, tube_seg=4)
    # straps around the head
    pts = [(cx - 0.026, y + 0.006, z - 0.012), (-0.094 * hx, 0.668, 0.060 * hz),
           (-0.108 * hx, 0.672, 0.010 * hz), (-0.100 * hx, 0.672, -0.040 * hz),
           (0.0, 0.675, -0.108 * hz), (0.098 * hx, 0.668, -0.030 * hz),
           (0.104 * hx, 0.654, 0.038 * hz), (0.060 * hx, 0.648, 0.110 * hz)]
    tube(mesh, pts, 0.0045, 'frame', w, seg=5, cap=True)


def add_beard(mesh, cfg, full=False):
    hx = cfg.get('head_x', 1.0)
    hz = cfg.get('head_z', 1.0)
    w = _head_w()

    def P(x, y, z):
        return (x * hx, y, z * hz)

    r_jaw = 0.026 if full else 0.022
    jaw_pts = [P(-0.084, 0.612, 0.030), P(-0.074, 0.578, 0.070), P(-0.048, 0.548, 0.102),
               P(0.0, 0.534, 0.122), P(0.048, 0.548, 0.102), P(0.074, 0.578, 0.070),
               P(0.084, 0.612, 0.030)]
    tube(mesh, jaw_pts, [0.020, r_jaw, r_jaw + 0.004, r_jaw + 0.006, r_jaw + 0.004, r_jaw, 0.020],
         'hair', w, seg=8, cap=True, outward=(0, 0, 1),
         uv_fn=lambda t, a: uv('hair', a, 0.15 + 0.7 * t))
    # chin volume
    ellipsoid_custom(mesh, P(0.0, 0.544, 0.118), (0.048, 0.034 if full else 0.028, 0.034), 'hair', w,
                     lat_seg=6, lon_seg=12, uv_fn=lambda u, v: uv('hair', u, v))
    # moustache
    for side in (1, -1):
        tube(mesh, [P(side * 0.004, 0.590, 0.132), P(side * 0.024, 0.588, 0.130), P(side * 0.046, 0.578, 0.114)],
             [0.009, 0.012, 0.007], 'hair', w, seg=7, cap=True, outward=(0, 0, 1))
    # sideburns joining the hair to the jaw
    for side in (1, -1):
        tube(mesh, [P(side * 0.098, 0.700, 0.022), P(side * 0.094, 0.650, 0.040), P(side * 0.084, 0.612, 0.040)],
             [0.012, 0.013, 0.014], 'hair', w, seg=7, cap=True, outward=(side, 0, 0))
    if full:
        # longer chin beard fringe
        for x in (-0.028, 0.0, 0.028):
            tube(mesh, [P(x, 0.536, 0.118), P(x * 1.1, 0.502, 0.110)], [0.018, 0.008], 'hair', w, seg=6, cap=True, outward=(0, 0, 1))
    return


def add_ears_pointed(mesh, cfg):
    hx = cfg.get('head_x', 1.0)
    hz = cfg.get('head_z', 1.0)
    w = _head_w()
    for side in (1, -1):
        base = (side * 0.100 * hx, 0.642, 0.012 * hz)
        tube(mesh, [base, (side * 0.128 * hx, 0.662, 0.000), (side * 0.162 * hx, 0.694, -0.020 * hz)],
             [0.022, 0.017, 0.003], 'skin', w, seg=7, cap=True, outward=(side, 0, 0), uv_fn=_skin_uvf)


# ------------------------------------------------------------------ props
def add_tie(mesh, cfg):
    tc = cfg['torso_xz']
    w = w_torso_y(0.30)
    z = 0.142 * tc
    # knot
    box(mesh, (0.0, 0.462, z - 0.004), (0.050, 0.046, 0.018), 'rib', w, rot_y=0.0)
    # blade tapering to the belt
    panel(mesh, [(-0.024, 0.448, z), (0.024, 0.448, z), (0.034, 0.165, z + 0.012 * tc), (0.0, 0.130, z + 0.016 * tc)],
          'rib', w, double=True)
    panel(mesh, [(-0.024, 0.448, z), (0.0, 0.130, z + 0.016 * tc), (-0.034, 0.165, z + 0.012 * tc), (-0.024, 0.448, z)],
          'rib', w, double=False)


def add_briefcase(mesh, cfg):
    """Rectangular leather briefcase with a rigid arched handle and four curled
    fingers plus thumb wrapped visibly over the grip in the right hand."""
    w = [(ARM_LR, 1.0)]
    cx = -0.226
    cy = -0.430
    cz = 0.020
    W, Ht, D = 0.350, 0.270, 0.105
    # main case body (slightly bevelled box with layered lid)
    box(mesh, (cx, cy, cz), (W, Ht, D), 'leather', w)
    box(mesh, (cx, cy + Ht * 0.5 - 0.018, cz), (W + 0.012, 0.038, D + 0.012), 'leather', w)
    # front and back panel seams / stitched border
    for zf in (cz + D * 0.5 + 0.002, cz - D * 0.5 - 0.002):
        for dx in (-W * 0.5 + 0.022, W * 0.5 - 0.022):
            box(mesh, (cx + dx, cy, zf), (0.014, Ht - 0.030, 0.006), 'leather', w)
        for dy in (-Ht * 0.5 + 0.020, Ht * 0.5 - 0.038):
            box(mesh, (cx, cy + dy, zf), (W - 0.030, 0.014, 0.006), 'leather', w)
    # metal clasps on the front flap
    for dx in (-0.090, 0.090):
        box(mesh, (cx + dx, cy + Ht * 0.5 - 0.060, cz + D * 0.5 + 0.006), (0.034, 0.042, 0.012), 'metal', w)
        box(mesh, (cx + dx, cy + Ht * 0.5 - 0.060, cz + D * 0.5 + 0.010), (0.016, 0.020, 0.008), 'metal', w)
    # metal corner guards
    for sx in (-1, 1):
        for sy in (-1, 1):
            box(mesh, (cx + sx * (W * 0.5 - 0.002), cy + sy * (Ht * 0.5 - 0.002), cz),
                (0.032, 0.032, D + 0.008), 'metal', w)
    # rigid arched handle: two posts and a thick grip bar
    top = cy + Ht * 0.5
    grip_y = -0.235
    for dx in (-0.075, 0.075):
        tube(mesh, [(cx + dx, top - 0.008, cz), (cx + dx, top + 0.030, cz),
                    (cx + dx * 0.92, grip_y - 0.004, cz)], [0.012, 0.012, 0.011], 'frame', w,
             seg=7, cap=True, outward=(0, 0, 1))
    tube(mesh, [(cx - 0.078, grip_y, cz), (cx - 0.020, grip_y + 0.004, cz), (cx + 0.020, grip_y + 0.004, cz),
                (cx + 0.078, grip_y, cz)], [0.011, 0.014, 0.014, 0.011], 'frame', w, seg=8, cap=True,
         outward=(0, 0, 1))
    # leather grip wrap on the bar
    ellipsoid_custom(mesh, (cx, grip_y + 0.004, cz), (0.060, 0.016, 0.017), 'leather', w, lat_seg=5, lon_seg=10)
    # four curled fingers coming over the top/front of the grip bar
    for i, dx in enumerate((-0.048, -0.018, 0.014, 0.044)):
        x = cx + dx
        r = 0.0135 if i in (1, 2) else 0.0120
        pts = [(x, grip_y + 0.050, cz - 0.008), (x, grip_y + 0.030, cz + 0.014),
               (x, grip_y + 0.008, cz + 0.024), (x, grip_y - 0.012, cz + 0.014),
               (x, grip_y - 0.020, cz - 0.006)]
        tube(mesh, pts, [r, r * 1.05, r, r * 0.95, r * 0.72], 'skin', w, seg=7, cap=True, outward=(0, 0, 1),
             uv_fn=_skin_uvf)
    # thumb wraps the near side of the grip
    tube(mesh, [(cx + 0.060, grip_y + 0.045, cz + 0.010), (cx + 0.072, grip_y + 0.018, cz + 0.026),
                (cx + 0.064, grip_y - 0.006, cz + 0.020)], [0.016, 0.015, 0.011], 'skin', w, seg=7,
         cap=True, outward=(1, 0, 1), uv_fn=_skin_uvf)
    # a couple of papers tucked under the lid edge
    box(mesh, (cx + 0.030, cy + Ht * 0.5 - 0.010, cz + D * 0.5 + 0.004), (0.200, 0.012, 0.014), 'tank', w)


def add_clipboard(mesh, cfg):
    w = [(ARM_LL, 1.0)]
    cx = 0.272
    cy = -0.275
    cz = 0.035
    box(mesh, (cx, cy, cz), (0.185, 0.265, 0.016), 'leather', w, rot_y=-0.10)
    box(mesh, (cx, cy - 0.010, cz + 0.011), (0.160, 0.225, 0.008), 'tank', w, rot_y=-0.10)
    # writing lines
    for k in range(4):
        box(mesh, (cx, cy + 0.070 - k * 0.040, cz + 0.017), (0.110, 0.006, 0.004), 'frame', w, rot_y=-0.10)
    # metal clip
    box(mesh, (cx, cy + 0.128, cz + 0.014), (0.090, 0.036, 0.020), 'metal', w, rot_y=-0.10)
    ellipsoid_custom(mesh, (cx, cy + 0.144, cz + 0.016), (0.022, 0.014, 0.016), 'metal', w, lat_seg=4, lon_seg=8)
    # pen clipped to the board
    tube(mesh, [(cx - 0.070, cy + 0.080, cz + 0.020), (cx - 0.070, cy - 0.010, cz + 0.020)],
         0.007, 'rib', w, seg=6, cap=True, outward=(0, 0, 1))


def add_stethoscope(mesh, cfg):
    tc = cfg['torso_xz']
    w_t = w_torso_y(0.40)
    # tubing around the neck and down the chest
    pts = [(-0.058 * tc, 0.470, 0.060), (-0.070 * tc, 0.420, 0.116),
           (-0.060 * tc, 0.320, 0.148), (-0.030 * tc, 0.240, 0.136),
           (0.020 * tc, 0.245, 0.132), (0.060 * tc, 0.300, 0.140)]
    ws = [w_neck_y(0.470), w_t, w_t, w_t, w_t, w_t]
    tube(mesh, pts, 0.0085, 'frame', ws, seg=6, cap=True, outward=(0, 0, 1))
    # earpieces over the shoulders
    for side in (1, -1):
        tube(mesh, [(side * 0.056 * tc, 0.472, 0.040), (side * 0.075 * tc, 0.495, 0.020),
                    (side * 0.084 * tc, 0.515, -0.014)], [0.008, 0.007, 0.005], 'frame',
             w_neck_y(0.49), seg=6, cap=True, outward=(side, 0, 0))
        ellipsoid_custom(mesh, (side * 0.086 * tc, 0.520, -0.016), (0.010, 0.014, 0.010), 'frame',
                         w_neck_y(0.49), lat_seg=4, lon_seg=6)
    # chest piece
    disc(mesh, (-0.002 * tc, 0.238, 0.142), 0.028, 'metal', w_t, seg=16, axis='z')
    disc(mesh, (-0.002 * tc, 0.238, 0.146), 0.019, 'tank', w_t, seg=14, axis='z')
    ring_tube(mesh, (-0.002 * tc, 0.238, 0.146), 0.022, 0.004, 'frame', w_t, axis='z', seg=16, tube_seg=4)


def add_badge(mesh, cfg):
    tc = cfg['torso_xz']
    w = w_torso_y(0.35)
    z = 0.140 * tc
    box(mesh, (0.090 * tc, 0.352, z), (0.052, 0.068, 0.010), 'tank', w)
    box(mesh, (0.090 * tc, 0.352, z + 0.007), (0.026, 0.026, 0.006), 'rib', w)
    box(mesh, (0.090 * tc, 0.352, z + 0.008), (0.008, 0.034, 0.006), 'tank', w)
    box(mesh, (0.090 * tc, 0.386, z + 0.004), (0.030, 0.014, 0.012), 'metal', w)


def add_camera(mesh, cfg):
    tc = cfg['torso_xz']
    w_t = w_torso_y(0.33)
    cx, cy, cz = 0.0, 0.290, 0.155 * tc
    box(mesh, (cx, cy, cz), (0.118, 0.074, 0.048), 'frame', w_t)
    box(mesh, (cx, cy + 0.032, cz), (0.124, 0.014, 0.052), 'metal', w_t)
    # lens barrel
    tube(mesh, [(cx, cy - 0.002, cz + 0.020), (cx, cy - 0.002, cz + 0.052)],
         [0.030, 0.032], 'metal', w_t, seg=14, cap=True, outward=(0, 0, 1))
    disc(mesh, (cx, cy - 0.002, cz + 0.054), 0.025, 'frame', w_t, seg=14, axis='z')
    disc(mesh, (cx, cy - 0.002, cz + 0.056), 0.014, 'eyes', w_t, seg=12, axis='z', glass=True)
    # viewfinder and shutter button
    box(mesh, (cx + 0.035, cy + 0.030, cz + 0.020), (0.022, 0.016, 0.014), 'frame', w_t)
    ellipsoid_custom(mesh, (cx - 0.040, cy + 0.040, cz), (0.010, 0.008, 0.010), 'metal', w_t, lat_seg=4, lon_seg=8)
    # neck strap
    for side in (1, -1):
        pts = [(side * 0.086, cy + 0.034, cz - 0.010), (side * 0.086, 0.400, 0.100 * tc),
               (side * 0.060, 0.480, 0.060 * tc), (side * 0.066, 0.470, -0.030)]
        ws = [w_t, w_t, w_neck_y(0.47), w_neck_y(0.47)]
        tube(mesh, pts, 0.0075, 'frame', ws, seg=6, cap=True, outward=(side, 0, 0))


def add_sling(mesh, cfg):
    tc = cfg['torso_xz']
    w_t = w_torso_y(0.30)
    w_arm = [(ARM_LL, 1.0)]
    # diagonal sling from the right shoulder to the left forearm
    pts = [(-0.110 * tc, 0.470, 0.082), (-0.060 * tc, 0.380, 0.142), (0.030 * tc, 0.250, 0.150),
           (0.120 * tc, 0.120, 0.132), (0.200, 0.030, 0.075), (0.228, -0.060, 0.030)]
    ws = [blend((TORSO, 0.8), (HEAD, 0.2)) if False else w_t, w_t, w_t, w_t, w_t, blend((TORSO, 0.4), (ARM_LL, 0.6))]
    tube(mesh, pts, 0.016, 'tank', ws, seg=7, cap=True, outward=(0, 0, 1),
         uv_fn=lambda t, a: uv('tank', a, 0.2 + 0.6 * t))
    # forearm support pouch
    ellipsoid_custom(mesh, (0.236, 0.000, 0.030), (0.060, 0.090, 0.066), 'tank',
                     blend((TORSO, 0.45), (ARM_LL, 0.55)), lat_seg=6, lon_seg=10,
                     uv_fn=lambda u, v: uv('tank', u, v))
    # strap around the neck at the back
    tube(mesh, [(-0.110 * tc, 0.470, 0.082), (-0.075, 0.490, 0.010), (-0.020, 0.500, -0.070),
                (0.060, 0.488, -0.060)], 0.014, 'tank', w_neck_y(0.49), seg=6, cap=True)


def add_arm_bands(mesh, cfg, region='metal'):
    ac = cfg['arm_xz']
    for side in (1, -1):
        for y, r_t in ((0.320, 0.054), (0.245, 0.050), (0.045, 0.043)):
            if y > 0.20:
                t = (0.398 - y) / (0.398 - 0.130)
                x = side * (0.192 + (0.250 - 0.192) * max(0.0, min(1.0, t)))
            else:
                x = side * 0.250
            bone_w = w_arm_y(y, side) if y < 0.32 else blend((TORSO, 0.25), (ARM_UL if side > 0 else ARM_UR, 0.75))
            rr = r_t * ac + 0.004
            ring_tube(mesh, (x, y, 0.0), rr, 0.007, region, bone_w, axis='y', seg=14, tube_seg=5)
            # bead accents hugging the upper-arm band
            if y > 0.25:
                for a in (-0.5, 0.4, 1.4, 2.4):
                    ellipsoid_custom(mesh, (x + np.sin(a) * (rr + 0.004), y, np.cos(a) * (rr + 0.004)),
                                     (0.008, 0.008, 0.008), 'rib', bone_w, lat_seg=3, lon_seg=6)
        # slim wrist bracelet
        ring_tube(mesh, (side * 0.250, -0.078, 0.0), 0.041 * ac + 0.004, 0.006, 'metal', _hand_w(side), axis='y', seg=12, tube_seg=5)


def add_leaf_skirt(mesh, cfg):
    tc = cfg['torso_xz']
    w_p = [(PELVIS, 1.0)]
    # dark under-shorts seat
    add_pelvis_piece(mesh, cfg, region='denim', style='shorts', waist=0.06)
    n = 14
    for ring, (y_top, length, out_r, wgt) in enumerate((
        (0.055, 0.245, 0.192, [(PELVIS, 0.88), (TORSO, 0.12)]),
        (0.045, 0.310, 0.206, [(PELVIS, 0.90), (TORSO, 0.10)]),
    )):
        for i in range(n):
            a = (i + (0.5 if ring else 0.0)) / n * 2 * np.pi
            sa, ca = np.sin(a), np.cos(a)
            rx = (out_r if ring == 0 else out_r + 0.012) * tc
            rz = (0.136 if ring == 0 else 0.148) * tc
            cx = rx * sa
            cz = -0.016 + rz * ca
            width = 0.074 if ring == 0 else 0.088
            drop = length * (0.82 + 0.18 * abs(np.cos(a)))
            if ring == 1 and i % 2 == 0:
                drop *= 0.86
            tx, tz = -ca, sa  # tangent around the waist
            p_top_l = (cx - tx * width * 0.5, y_top, cz - tz * width * 0.5)
            p_top_r = (cx + tx * width * 0.5, y_top, cz + tz * width * 0.5)
            # pointed leaf tip flaring slightly outward
            flare = 0.030
            tip = (cx * (1.0 + flare / max(0.05, abs(cx) + 0.09)) + 0.0, y_top - drop,
                   cz + 0.010 * ca)
            mid_y = y_top - drop * 0.52
            mid_l = (cx - tx * width * 0.46 + sa * 0.014, mid_y, cz - tz * width * 0.46 + ca * 0.014)
            mid_r = (cx + tx * width * 0.46 + sa * 0.014, mid_y, cz + tz * width * 0.46 + ca * 0.014)
            panel(mesh, [p_top_l, p_top_r, mid_r, mid_l], 'rib', wgt, double=True)
            panel(mesh, [mid_l, mid_r, tip, tip], 'rib', wgt, double=False)
            # leaf midrib
            tube(mesh, [(cx, y_top, cz + 0.006 * ca), tip], [0.007, 0.003], 'hoodie', wgt, seg=5, cap=True)
    # vine belt with beads
    ring_tube(mesh, (0.0, 0.070, -0.016), 0.190 * tc, 0.014, 'leather', blend((PELVIS, 0.8), (TORSO, 0.2)), axis='y', seg=20, tube_seg=5)
    for a in np.linspace(0, 2 * np.pi, 10, endpoint=False):
        ellipsoid_custom(mesh, (0.196 * tc * np.sin(a), 0.078, -0.016 + 0.138 * tc * np.cos(a)),
                         (0.011, 0.011, 0.011), 'metal', blend((PELVIS, 0.8), (TORSO, 0.2)), lat_seg=3, lon_seg=6)
    ellipsoid_custom(mesh, (0.0, 0.078, 0.128 * tc), (0.028, 0.026, 0.016), 'tank', blend((PELVIS, 0.8), (TORSO, 0.2)), lat_seg=4, lon_seg=8)


def add_backpack(mesh, cfg, region='leather', strap_region='leather', scale=1.0):
    tc = cfg['torso_xz']
    w_t = w_torso_y(0.28)
    cx, cy, cz = 0.0, 0.265, -0.215 * tc
    W, Ht, D = 0.265 * scale, 0.300 * scale, 0.125 * scale
    box(mesh, (cx, cy, cz), (W, Ht, D), region, w_t)
    ellipsoid_custom(mesh, (cx, cy + Ht * 0.5 - 0.01, cz), (W * 0.48, 0.045, D * 0.56), region, w_t, lat_seg=5, lon_seg=12)
    # flap and pockets
    box(mesh, (cx, cy + 0.085 * scale, cz - D * 0.5 - 0.010), (W * 0.84, 0.140 * scale, 0.026), 'rib', w_t)
    box(mesh, (cx, cy + 0.070 * scale, cz - D * 0.5 - 0.022), (0.036, 0.050, 0.010), 'metal', w_t)
    box(mesh, (cx, cy - 0.070 * scale, cz - D * 0.5 - 0.010), (W * 0.62, 0.095 * scale, 0.030), region, w_t)
    # rolled blanket on top
    tube(mesh, [(cx - W * 0.46, cy + Ht * 0.5 + 0.020, cz), (cx + W * 0.46, cy + Ht * 0.5 + 0.020, cz)],
         0.036 * scale, 'tank', w_t, seg=10, cap=True, outward=(0, 1, 0))
    for side in (1, -1):
        # shoulder straps
        pts = [(side * 0.100 * tc, cy + 0.090, cz + 0.030), (side * 0.105 * tc, 0.440, -0.070),
               (side * 0.112 * tc, 0.470, 0.020), (side * 0.105 * tc, 0.400, 0.112 * tc),
               (side * 0.100 * tc, 0.240, 0.140 * tc)]
        ws = [w_t, w_t, w_t, w_t, w_t]
        tube(mesh, pts, 0.015 * scale, strap_region, ws, seg=6, cap=True, outward=(side, 0, 0))


def add_sword_shield(mesh, cfg):
    tc = cfg['torso_xz']
    w = w_torso_y(0.30)
    # round green shield with gold rim on the back
    cz = -0.205 * tc
    cy = 0.275
    disc(mesh, (0.030, cy, cz - 0.030), 0.195, 'hoodie', w, seg=24, axis='z')
    # shield front face is toward -z; flip normals by adding a back panel
    disc(mesh, (0.030, cy, cz - 0.036), 0.195, 'hoodie', w, seg=24, axis='z')
    ring_tube(mesh, (0.030, cy, cz - 0.034), 0.195, 0.014, 'metal', w, axis='z', seg=24, tube_seg=6)
    ellipsoid_custom(mesh, (0.030, cy, cz - 0.052), (0.050, 0.050, 0.030), 'metal', w, lat_seg=5, lon_seg=12)
    # gold chevron
    for side in (1, -1):
        tube(mesh, [(0.030 + side * 0.112, cy + 0.050, cz - 0.050), (0.030 + side * 0.060, cy - 0.060, cz - 0.048),
                    (0.030, cy - 0.020, cz - 0.050)], [0.012, 0.012, 0.012], 'rib', w, seg=5, cap=True)
    # sword diagonally across the back, hilt above the right shoulder
    hx0, hy0, hz0 = -0.125, 0.495, -0.185 * tc
    tx0, ty0, tz0 = 0.120, -0.060, -0.180 * tc
    # blade
    tube(mesh, [(hx0, hy0, hz0), ((hx0 + tx0) / 2, (hy0 + ty0) / 2, (hz0 + tz0) / 2), (tx0, ty0, tz0)],
         [0.024, 0.022, 0.006], 'metal', w, seg=6, cap=True, outward=(0, 0, -1))
    # crossguard and grip
    gx, gy, gz = hx0 + (tx0 - hx0) * 0.10, hy0 + (ty0 - hy0) * 0.10, hz0 - 0.010
    tube(mesh, [(gx - 0.060, gy - 0.020, gz), (gx + 0.060, gy + 0.020, gz)], 0.012, 'rib', w, seg=6, cap=True)
    tube(mesh, [(hx0 - 0.020, hy0 + 0.035, gz), (hx0 + 0.020, hy0 - 0.025, gz)], 0.014, 'leather', w, seg=6, cap=True)
    ellipsoid_custom(mesh, (hx0 - 0.022, hy0 + 0.040, gz), (0.020, 0.020, 0.020), 'metal', w, lat_seg=4, lon_seg=8)


def add_thigh_strap(mesh, cfg, holster=False):
    lc = cfg['leg_xz']
    side = -1
    cx = side * 0.108
    w = w_leg_y(-0.28, side)
    ring_tube(mesh, (cx, -0.275, 0.0), 0.082 * lc, 0.011, 'leather', w, axis='y', seg=14, tube_seg=5)
    ring_tube(mesh, (cx, -0.325, 0.0), 0.080 * lc, 0.010, 'leather', w, axis='y', seg=14, tube_seg=5)
    # pouch on the outer thigh
    box(mesh, (side * 0.190 * lc, -0.300, 0.020), (0.036, 0.105, 0.075), 'leather', w)
    box(mesh, (side * 0.192 * lc, -0.020 + -0.285, 0.020), (0.012, 0.040, 0.050), 'metal', w)
    if holster:
        box(mesh, (side * 0.194 * lc, -0.300, -0.040), (0.030, 0.120, 0.060), 'frame', w)
        # pistol grip sticking up
        tube(mesh, [(side * 0.190 * lc, -0.240, -0.050), (side * 0.188 * lc, -0.200, -0.075)], [0.016, 0.014],
             'frame', w, seg=6, cap=True)
    # connecting strap to the belt
    tube(mesh, [(side * 0.108, -0.275, 0.070), (side * 0.170 * lc, -0.160, 0.090),
                (side * 0.180 * tc_global(cfg), 0.030, 0.100)], 0.010, 'leather', w, seg=5, cap=True)


def tc_global(cfg):
    return cfg['torso_xz']


def add_chest_strap(mesh, cfg):
    tc = cfg['torso_xz']
    w_t = w_torso_y(0.30)
    pts = [(0.115 * tc, 0.462, 0.050), (0.070 * tc, 0.380, 0.134), (-0.020 * tc, 0.250, 0.146),
           (-0.110 * tc, 0.120, 0.128), (-0.168 * tc, 0.050, 0.090)]
    tube(mesh, pts, 0.014, 'frame', w_t, seg=6, cap=True, outward=(0, 0, 1))
    # buckle on the chest
    box(mesh, (-0.020 * tc, 0.250, 0.152), (0.036, 0.042, 0.014), 'metal', w_t)


def add_gloves(mesh, cfg, region='leather', scale=1.0, fingers=False):
    hx = cfg.get('hand_xz', 1.0)
    for side in (1, -1):
        w = _hand_w(side)
        # wrist cuff
        ring_tube(mesh, (side * 0.250, -0.105, 0.0), 0.044 * scale, 0.012, region, w, axis='y', seg=12, tube_seg=5)
        # palm/back-of-hand shell over the base hand
        ellipsoid_custom(mesh, (side * 0.250, -0.170, 0.020), (0.046 * scale, 0.070, 0.052 * scale), region, w,
                         lat_seg=6, lon_seg=10)
        # knuckle pad
        ellipsoid_custom(mesh, (side * 0.250, -0.228, 0.020), (0.040 * scale, 0.026, 0.050 * scale), 'rib' if region != 'rib' else 'tank', w,
                         lat_seg=4, lon_seg=8)
        if fingers:
            for i in range(4):
                dx = (i - 1.5) * 0.023
                tube(mesh, [(side * 0.250 + dx, -0.250, 0.030), (side * 0.250 + dx, -0.315, 0.038),
                            (side * 0.250 + dx, -0.345, 0.042)], [0.011, 0.010, 0.008], region, w, seg=6, cap=True)


def add_watch(mesh, cfg):
    w = [(ARM_LL, 1.0)]
    ring_tube(mesh, (0.250, -0.086, 0.0), 0.046, 0.009, 'leather', w, axis='y', seg=12, tube_seg=5)
    disc(mesh, (0.292, -0.086, 0.018), 0.021, 'metal', w, seg=14, axis='x')
    disc(mesh, (0.294, -0.086, 0.018), 0.015, 'frame', w, seg=12, axis='x')


def add_choker(mesh, cfg):
    w = w_neck_y(0.492)
    ring_tube(mesh, (0.0, 0.492, 0.0), 0.062, 0.010, 'frame', w, axis='y', seg=18, tube_seg=5)
    ring_tube(mesh, (0.0, 0.462, 0.064), 0.014, 0.004, 'metal', w, axis='z', seg=10, tube_seg=4)


def add_sash(mesh, cfg):
    tc = cfg['torso_xz']
    w_t = w_torso_y(0.30)
    # broad diagonal crimson sash from right shoulder to left hip
    wb = blend((TORSO, 0.75), (PELVIS, 0.25))
    for k, off in enumerate((-0.022, 0.0, 0.022)):
        pts = [(-0.130 * tc, 0.455 + off * 0.2, -0.030), (-0.100 * tc, 0.400, 0.118 + off * 0.4),
               (-0.010 * tc, 0.285, 0.146 + off * 0.4), (0.085 * tc, 0.170, 0.136 + off * 0.4),
               (0.160 * tc, 0.060, 0.112 + off * 0.3), (0.196 * tc, 0.010, 0.030)]
        ws = [w_t, w_t, w_t, w_t, wb, wb]
        tube(mesh, pts, 0.016, 'rib', ws, seg=6, cap=True, outward=(0, 0, 1), uv_fn=lambda t, a: uv('rib', a, t))
    # gold sash ends at the hip
    for dx in (-0.020, 0.020):
        box(mesh, (0.190 * tc + dx, -0.050, 0.070), (0.018, 0.090, 0.012), 'metal', wb)


def add_epaulettes(mesh, cfg):
    tc = cfg['torso_xz']
    for side in (1, -1):
        w = w_shoulder((side * 0.17, 0.45, 0.0), side, 0.2, 0.6)
        box(mesh, (side * 0.165 * tc, 0.462, -0.006), (0.095, 0.022, 0.104), 'metal', w)
        box(mesh, (side * 0.172 * tc, 0.474, -0.006), (0.060, 0.012, 0.080), 'rib', w)


def add_bow_tie(mesh, cfg):
    w = w_torso_y(0.44)
    z = 0.092
    for side in (1, -1):
        pts = [(0.0, 0.455, z), (side * 0.064, 0.478, z - 0.010), (side * 0.064, 0.430, z - 0.010)]
        panel(mesh, pts, 'leather', w, double=True)
    ellipsoid_custom(mesh, (0.0, 0.454, z + 0.004), (0.020, 0.020, 0.018), 'leather', w, lat_seg=5, lon_seg=8)


def add_ornament_belt(mesh, cfg):
    pass  # folded into add_leaf_skirt


def add_hair_bun_extra(mesh, cfg):
    pass
