"""Phase 2 art-standard builders for Noah and Riot Rex."""
import numpy as np

from hero_mesh import (
    PELVIS, TORSO, HEAD, ARM_UL, ARM_LL, ARM_UR, ARM_LR,
    THIGH_L, SHIN_L, THIGH_R, SHIN_R, blend,
)
from hero_v2_base import (
    load_quaternius, add_retargeted, component_labels, region_scale_deform,
    head_only_deform, eye_deform,
)
from hero_v2_atlas import uv_eye, uv_brow, uv_stubble
from hero_v2_roster_atlas import _paint_body, _paint_eyes, _paint_brows
from hero_v2_parts import ellipsoid_custom, tube, panel, box, disc, ring_tube, smooth, clamp, w_leg_y, w_torso_y
from hero_phase2_atlas import P2_DEFS, uvp
from hero_phase2_common import (
    uv_skin, _tuv, loft2, ellipsoid2, tube2, ribbon2, panel2, box2, disc2, oval_ring,
    loft_z2, w_neck, w_arm_all, w_torso_shoulders, w_skirt, arm_cx,
    add_neck_human, add_ear, add_bare_arm, add_hand, add_cuff, add_boot, add_hair_cap,
)


def _retarget_face(m, q, cfg, keep=None, labels=None, brow_deform=None):
    keep = keep or {'head', 'head_side', 'nose'}
    add_retargeted(m, q['parts']['body'], q, uv_scale=0.75,
                   deform=region_scale_deform(cfg), keep=keep, labels=labels)
    add_retargeted(m, q['parts']['eyes'], q, uv_map=uv_eye, deform=eye_deform(cfg))
    add_retargeted(m, q['parts']['brows'], q, uv_map=uv_brow,
                   deform=(brow_deform or head_only_deform)(cfg))


def _noah_brow_deform(cfg):
    """Keep Noah's brows flush on the brow ridge.

    The shared helper lifts the whole brow 1.7 cm off the forehead (a Phase 2
    top-down hack).  In three-quarter and profile views that reads as floating
    black blades.  This version only shapes the brow, adds a few millimetres of
    lift and sinks the stray lower strip behind the forehead.
    """
    def fn(pos, wl):
        out = pos.copy()
        hx = cfg.get('head_x', 1.0)
        hz = cfg.get('head_z', 1.0)
        out[:, 0] *= hx
        out[:, 2] *= hz
        sx = cfg.get('brow_scale_x', 1.0)
        sy = cfg.get('brow_scale_y', 1.0)
        tilt = cfg.get('brow_tilt', 0.0)
        lift = cfg.get('brow_lift', 0.0)
        inner = cfg.get('brow_inner', 0.0)
        for i, p in enumerate(out):
            x, y, z = p
            cx = (0.037 if x >= 0 else -0.037) * hx
            out[i, 0] = cx + (x - cx) * sx
            out[i, 1] = 0.668 + (y - 0.668) * sy + lift + tilt * (abs(x) / 0.045) + inner * np.exp(-(x / 0.022) ** 2)
            out[i, 2] += 0.0015
            if y < 0.660:
                out[i, 2] -= 0.012
        return out
    return fn


def _interp(y, table):
    """Linear interpolation of (y, value) pairs sorted ascending by y."""
    ys = [p[0] for p in table]
    vs = [p[1] for p in table]
    if y <= ys[0]:
        return vs[0]
    if y >= ys[-1]:
        return vs[-1]
    for i in range(len(ys) - 1):
        if ys[i] <= y <= ys[i + 1]:
            t = (y - ys[i]) / (ys[i + 1] - ys[i])
            return vs[i] + (vs[i + 1] - vs[i]) * t
    return vs[-1]


# ================================================================== NOAH
NOAH_PROFILE = [
    (-0.118, 0.176, 0.122), (-0.090, 0.181, 0.125), (-0.040, 0.176, 0.121),
    (0.040, 0.167, 0.115), (0.120, 0.168, 0.116), (0.200, 0.177, 0.121),
    (0.280, 0.188, 0.127), (0.350, 0.197, 0.132), (0.400, 0.201, 0.134),
    (0.438, 0.194, 0.129), (0.462, 0.176, 0.121), (0.486, 0.140, 0.109),
    (0.506, 0.100, 0.094), (0.516, 0.076, 0.086),
]


def _noah_front_z(y, extra=0.0):
    table = [(p[0], p[2]) for p in NOAH_PROFILE]
    return _interp(y, table) + extra


def add_noah_hoodie(m):
    rings = [{'y': y, 'rx': rx, 'rz': rz} for y, rx, rz in NOAH_PROFILE]
    hood_w = lambda yy, xx, zz, uu, vv: w_torso_shoulders(yy, xx, zz)
    # cap_top is left open at the small neck ring; the hood collar covers it
    loft2(m, rings, 22, 'hoodie', weights=hood_w, cap_bottom=True, cap_top=False, superellipse=0.88,
          u_scale=1.0, v_scale=1.0)

    # ribbed hem band, continuous all the way round and hugging the waist
    hem = [
        {'y': -0.140, 'rx': 0.170, 'rz': 0.117},
        {'y': -0.128, 'rx': 0.179, 'rz': 0.124},
        {'y': -0.102, 'rx': 0.182, 'rz': 0.126},
        {'y': -0.080, 'rx': 0.179, 'rz': 0.123},
    ]
    loft2(m, hem, 22, 'rib', weights=hood_w, cap_bottom=True, cap_top=False, superellipse=0.88,
          uv_fn=lambda u, v, r, i: uvp('rib', u, 0.10 + 0.80 * v))

    # kangaroo pocket: a slightly raised double panel with a ribbed top edge
    for side in (1, -1):
        prings = []
        for y, grow in ((-0.062, 0.009), (-0.020, 0.012), (0.032, 0.013), (0.078, 0.013), (0.092, 0.010)):
            rx = _interp(y, [(p[0], p[1]) for p in NOAH_PROFILE]) + grow
            rz = _interp(y, [(p[0], p[2]) for p in NOAH_PROFILE]) + grow
            prings.append({'y': y, 'rx': rx, 'rz': rz,
                           'a0': 0.23 if side > 0 else 2 * np.pi - 0.66,
                           'a1': 0.66 if side > 0 else 2 * np.pi - 0.23})
        loft2(m, prings, 7, 'hoodie', weights=hood_w, arc='ring', superellipse=0.88,
              uv_fn=lambda u, v, r, i: uvp('hoodie', u, 0.40 + 0.35 * v))
        # pocket mouth welt / top hem along the arc of the upper edge
        arc_pts = []
        for i in range(6):
            a = 0.25 + 0.40 * i / 5.0 if side > 0 else 2 * np.pi - 0.25 - 0.40 * i / 5.0
            rx = _interp(0.092, [(p[0], p[1]) for p in NOAH_PROFILE]) + 0.013
            rz = _interp(0.092, [(p[0], p[2]) for p in NOAH_PROFILE]) + 0.013
            arc_pts.append((rx * np.sin(a), 0.093, rz * np.cos(a)))
        tube2(m, arc_pts, 0.0045, 'rib', [(TORSO, 1.0)], seg=5, cap=True, outward=(0, 1, 0))

    # centre zipper: tape, coil, slider and pull, all riding the cloth surface
    ys = [-0.130, -0.095, -0.040, 0.020, 0.085, 0.150, 0.225, 0.300, 0.365, 0.420, 0.462, 0.494, 0.510]
    for side in (1, -1):
        pts = []
        for y in ys:
            x = side * 0.0072
            rx = _interp(y, [(p[0], p[1]) for p in NOAH_PROFILE])
            rz = _interp(y, [(p[0], p[2]) for p in NOAH_PROFILE])
            z = rz * np.sqrt(max(0.05, 1.0 - (x / rx) ** 2)) + 0.0046
            pts.append((x, y, z))
        tube2(m, pts, 0.0020, 'frame', [(TORSO, 1.0)], seg=5, cap=True, outward=(0, 0, 1))
    coil = []
    for y in ys:
        rx = _interp(y, [(p[0], p[1]) for p in NOAH_PROFILE])
        rz = _interp(y, [(p[0], p[2]) for p in NOAH_PROFILE])
        coil.append((0.0, y, rz + 0.0058))
    tube2(m, coil, 0.0014, 'steel', [(TORSO, 1.0)], seg=5, cap=True, outward=(0, 0, 1))
    # slider + pull tab at the upper chest
    y = 0.448
    z = _noah_front_z(y, 0.009)
    box2(m, (0.0, y, z), (0.010, 0.018, 0.006), 'steel', [(TORSO, 1.0)])
    box2(m, (0.0, y - 0.020, z + 0.003), (0.007, 0.020, 0.004), 'steel', [(TORSO, 1.0)])
    oval_ring(m, (0.0, y - 0.014, z + 0.006), 0.0055, 0.009, 0.0017, 'steel', [(TORSO, 1.0)], seg=12, tube_seg=5)

    # ---- hood: a real bag behind the neck, with a rolled rim and open front
    w_t = [(TORSO, 1.0)]
    hood_rings = [
        {'y': 0.392, 'rx': 0.104, 'rz': 0.088, 'cz': -0.030, 'w': w_t, 'a0': 1.00, 'a1': 5.28},
        {'y': 0.438, 'rx': 0.112, 'rz': 0.106, 'cz': -0.046, 'w': w_t, 'a0': 1.10, 'a1': 5.18},
        {'y': 0.490, 'rx': 0.110, 'rz': 0.110, 'cz': -0.058, 'w': w_t, 'a0': 1.24, 'a1': 5.04},
        {'y': 0.538, 'rx': 0.096, 'rz': 0.100, 'cz': -0.060, 'w': w_t, 'a0': 1.44, 'a1': 4.84},
        {'y': 0.576, 'rx': 0.068, 'rz': 0.078, 'cz': -0.050, 'w': w_t, 'a0': 1.74, 'a1': 4.54},
    ]
    loft2(m, hood_rings, 12, 'hoodie', weights=None, arc='ring', superellipse=0.95,
          uv_fn=lambda u, v, r, i: uvp('hoodie', u, 0.22 + 0.55 * v))
    # inner hood bag so the opening reads as a fold with depth
    inner_hood = [
        {'y': 0.404, 'rx': 0.094, 'rz': 0.080, 'cz': -0.030, 'w': w_t, 'a0': 1.15, 'a1': 5.13},
        {'y': 0.470, 'rx': 0.099, 'rz': 0.096, 'cz': -0.050, 'w': w_t, 'a0': 1.35, 'a1': 4.93},
        {'y': 0.530, 'rx': 0.086, 'rz': 0.088, 'cz': -0.056, 'w': w_t, 'a0': 1.58, 'a1': 4.70},
        {'y': 0.565, 'rx': 0.058, 'rz': 0.066, 'cz': -0.046, 'w': w_t, 'a0': 1.86, 'a1': 4.42},
    ]
    loft2(m, inner_hood, 12, 'rib', weights=None, arc='ring', superellipse=0.95,
          uv_fn=lambda u, v, r, i: uvp('rib', u, 0.15 + 0.5 * v))
    # rolled collar rim (U-shaped, open at the throat)
    rim_pts = []
    n = 28
    for i in range(n + 1):
        a = 0.34 + (2 * np.pi - 0.68) * i / n
        rx = 0.094
        rz = 0.086
        y = 0.494 + 0.012 * np.sin(a * 2.0) * 0.5 + 0.006 * (1.0 - np.cos(a)) * 0.5
        rim_pts.append((rx * np.sin(a), y, -0.016 + rz * np.cos(a)))
    tube2(m, rim_pts, 0.0225, 'hoodie', w_t, seg=9, cap=True, outward=(0, 0, 1),
          uv_fn=lambda t, a: uvp('hoodie', a, 0.10 + 0.25 * t))
    # hood peak rim tube along the top back edge
    top_pts = []
    for i in range(11):
        a = 1.74 + (4.54 - 1.74) * i / 10
        top_pts.append((0.068 * np.sin(a), 0.576, -0.050 + 0.078 * np.cos(a)))
    tube2(m, top_pts, 0.012, 'rib', w_t, seg=7, cap=True, outward=(0, 0, -1))
    # hood seam at centre back
    seam = [(0.0, 0.405, -0.118), (0.0, 0.465, -0.166), (0.0, 0.530, -0.158), (0.0, 0.572, -0.128)]
    tube2(m, seam, 0.0032, 'rib', w_t, seg=5, cap=True, outward=(0, 0, -1))

    # drawstrings with metal aglets
    for side in (1, -1):
        pts = [(side * 0.040, 0.500, 0.094), (side * 0.046, 0.452, 0.127),
               (side * 0.048, 0.398, 0.130), (side * 0.044, 0.352, 0.126),
               (side * 0.042, 0.322, 0.122)]
        tube2(m, pts, 0.0033, 'tank', [w_t] * 5, seg=6, cap=True, outward=(0, 0, 1))
        ellipsoid2(m, (side * 0.042, 0.312, 0.121), (0.0042, 0.009, 0.0042), 'steel', w_t, lat_seg=5, lon_seg=8)

    # sleeves: shoulder-domed, blended, with folded ribbed cuffs
    for side in (1, -1):
        add_bare_arm(m, side, region='hoodie', radius_scale=1.0,
                     uv_fn=lambda u, v, r, i: uvp('hoodie', u, 0.10 + 0.80 * v),
                     sleeve=True, y_bottom=-0.130, cap_bottom=False)
        # elbow fold crease line (subtle)
        pts = [(side * 0.250 + 0.049 * np.cos(a), 0.104 + 0.014 * np.sin(a), 0.012 * np.sin(a))
               for a in np.linspace(0.6, 2 * np.pi - 0.9, 7)]
        tube2(m, pts, 0.0026, 'rib', blend((ARM_UL if side > 0 else ARM_UR, 0.5), (ARM_LL if side > 0 else ARM_LR, 0.5)),
              seg=5, cap=True, outward=(side, 0, 0))
        add_noah_cuff(m, side, top_y=-0.090, bottom_y=-0.148, region='rib')
        add_noah_hand(m, side, scale=1.05, region='skin', helpers=True)


def add_noah_jeans(m):
    # seat and hips: closes the crotch and gives the thighs a rounded origin
    seat = [
        {'y': -0.158, 'rx': 0.126, 'rz': 0.090, 'w': w_torso_shoulders(-0.158, 0.0, 0.0)},
        {'y': -0.138, 'rx': 0.148, 'rz': 0.104, 'w': [(PELVIS, 1.0)]},
        {'y': -0.100, 'rx': 0.158, 'rz': 0.110, 'w': [(PELVIS, 1.0)]},
        {'y': -0.050, 'rx': 0.162, 'rz': 0.112, 'w': [(PELVIS, 1.0)]},
        {'y': 0.000, 'rx': 0.164, 'rz': 0.113, 'w': w_torso_shoulders(0.0, 0.0, 0.0)},
        {'y': 0.040, 'rx': 0.160, 'rz': 0.108, 'w': w_torso_shoulders(0.040, 0.0, 0.0)},
        {'y': 0.066, 'rx': 0.152, 'rz': 0.100, 'w': w_torso_shoulders(0.066, 0.0, 0.0)},
    ]
    loft2(m, seat, 20, 'denim', weights=None, cap_bottom=True, cap_top=True, superellipse=0.86,
          uv_fn=lambda u, v, r, i: uvp('denim', u, 0.02 + 0.40 * v))
    # The hoodie covers the waistband and fly, so the jeans stay clean under it.
    # legs, with rounded thigh tops and shaped knees/calves
    for side in (1, -1):
        spec = [
            (-0.895, 0.108, 0.059, 0.064), (-0.865, 0.108, 0.061, 0.066),
            (-0.800, 0.108, 0.066, 0.071), (-0.720, 0.108, 0.073, 0.078),
            (-0.640, 0.108, 0.079, 0.084), (-0.575, 0.108, 0.082, 0.087),
            (-0.530, 0.107, 0.078, 0.083), (-0.490, 0.107, 0.075, 0.080),
            (-0.440, 0.106, 0.081, 0.086), (-0.360, 0.103, 0.089, 0.094),
            (-0.270, 0.100, 0.095, 0.100), (-0.180, 0.096, 0.096, 0.102),
            (-0.105, 0.090, 0.082, 0.098), (-0.055, 0.088, 0.074, 0.092),
            (-0.025, 0.086, 0.060, 0.078),
        ]
        rings = []
        for y, cx, rx, rz in spec:
            w = w_leg_y(y, side)
            if y > -0.10:
                t = smooth(-0.04, -0.13, y)
                w = blend((PELVIS, 0.42 * (1 - t)), (THIGH_L if side > 0 else THIGH_R, 0.58 + 0.42 * t))
            rings.append({'y': y, 'cx': side * cx, 'rx': rx, 'rz': rz, 'w': w})
        rings.sort(key=lambda r: r['y'])
        loft2(m, rings, 16, 'denim', weights=None, cap_bottom=True, cap_top=True, superellipse=0.92,
              uv_fn=lambda u, v, r, i: uvp('denim', u, 0.18 + 0.80 * v))
        # turned-up cuff with thickness
        cw = [(SHIN_L if side > 0 else SHIN_R, 1.0)]
        cuff = [
            {'y': -0.906, 'cx': side * 0.108, 'rx': 0.060, 'rz': 0.065, 'w': cw},
            {'y': -0.892, 'cx': side * 0.108, 'rx': 0.068, 'rz': 0.073, 'w': cw},
            {'y': -0.856, 'cx': side * 0.108, 'rx': 0.070, 'rz': 0.075, 'w': cw},
            {'y': -0.842, 'cx': side * 0.108, 'rx': 0.064, 'rz': 0.069, 'w': cw},
        ]
        loft2(m, cuff, 16, 'denim', weights=None, cap_bottom=True, cap_top=True, superellipse=0.92,
              uv_fn=lambda u, v, r, i: uvp('denim', u, 0.90 + 0.08 * v))


def add_noah_cuff(m, side, top_y=-0.090, bottom_y=-0.148, region='rib'):
    """Folded ribbed cuff with an open mouth and a real cloth lining.

    The cuff is one continuous cross-section: outer wall up, rolled lip, then
    the inner lining returns toward the forearm.  The wrist skin passes through
    the lined mouth and up into the sleeve, so no flat cap or dark shelf can open
    between cuff and hand in any pose.
    """
    bone = ARM_LL if side > 0 else ARM_LR
    w = [(bone, 1.0)]
    cx = side * 0.250
    bulge = (top_y + bottom_y) * 0.5 - 0.003
    rings = [
        {'y': bottom_y - 0.010, 'cx': cx, 'rx': 0.0430, 'rz': 0.0450, 'w': w},
        {'y': bottom_y - 0.002, 'cx': cx, 'rx': 0.0480, 'rz': 0.0500, 'w': w},
        {'y': -0.132, 'cx': cx, 'rx': 0.0580, 'rz': 0.0600, 'w': w},
        {'y': top_y - 0.015, 'cx': cx, 'rx': 0.0560, 'rz': 0.0580, 'w': w},
        {'y': top_y + 0.006, 'cx': cx, 'rx': 0.0480, 'rz': 0.0500, 'w': w},
        {'y': top_y + 0.002, 'cx': cx, 'rx': 0.0430, 'rz': 0.0450, 'w': w},
        {'y': top_y - 0.022, 'cx': cx, 'rx': 0.0345, 'rz': 0.0365, 'w': w},
        {'y': bottom_y - 0.004, 'cx': cx, 'rx': 0.0375, 'rz': 0.0395, 'w': w},
        {'y': bottom_y - 0.009, 'cx': cx, 'rx': 0.0400, 'rz': 0.0420, 'w': w},
        # close the rolled lip back onto the outer edge
        {'y': bottom_y - 0.010, 'cx': cx, 'rx': 0.0430, 'rz': 0.0450, 'w': w},
    ]
    loft2(m, rings, 16, region, weights=None, cap_bottom=False, cap_top=False,
          superellipse=0.95)


def add_noah_hand(m, side, scale=1.0, region='skin', helpers=True):
    """Continuous wrist-to-palm hand with thickness, thumb base, webbing and curl.

    The skin loft starts inside the sleeve and lining, narrows at the wrist
    crease, widens into a softly squared palm and ends in a knuckle bridge.  The
    wrist span is recorded for the rig so the forearm blends smoothly into the
    wrist helper, while fingers stay on their own visual helpers.
    """
    bone = ARM_LL if side > 0 else ARM_LR
    w = [(bone, 1.0)]
    suffix = 'L' if side > 0 else 'R'
    fn4 = lambda u, v, r, i: uv_skin(u, v)
    cx = side * 0.247
    v_start = len(m.pos)

    # continuous wrist -> palm -> knuckle bridge (top is hidden inside the sleeve)
    hand_rings = [
        {'y': -0.258, 'cx': cx - side * 0.008, 'rx': 0.0040 * scale, 'rz': 0.0100 * scale, 'w': w},
        {'y': -0.255, 'cx': cx - side * 0.007, 'rx': 0.0100 * scale, 'rz': 0.0240 * scale, 'w': w},
        {'y': -0.251, 'cx': cx - side * 0.006, 'rx': 0.0160 * scale, 'rz': 0.0340 * scale, 'w': w},
        {'y': -0.246, 'cx': cx - side * 0.005, 'rx': 0.0200 * scale, 'rz': 0.0410 * scale, 'w': w},
        {'y': -0.240, 'cx': cx - side * 0.004, 'rx': 0.0225 * scale, 'rz': 0.0455 * scale, 'w': w},
        {'y': -0.232, 'cx': cx - side * 0.003, 'rx': 0.0235 * scale, 'rz': 0.0475 * scale, 'w': w},
        {'y': -0.226, 'cx': cx - side * 0.003, 'rx': 0.0240 * scale, 'rz': 0.0482 * scale, 'w': w},
        {'y': -0.210, 'cx': cx - side * 0.002, 'rx': 0.0250 * scale, 'rz': 0.0480 * scale, 'w': w},
        {'y': -0.186, 'cx': cx, 'rx': 0.0280 * scale, 'rz': 0.0452 * scale, 'w': w},
        {'y': -0.166, 'cx': cx + side * 0.001, 'rx': 0.0272 * scale, 'rz': 0.0400 * scale, 'w': w},
        {'y': -0.153, 'cx': side * 0.247, 'rx': 0.0278 * scale, 'rz': 0.0362 * scale, 'w': w},
        {'y': -0.138, 'cx': side * 0.247, 'rx': 0.0288 * scale, 'rz': 0.0336 * scale, 'w': w},
        {'y': -0.110, 'cx': side * 0.247, 'rx': 0.0320 * scale, 'rz': 0.0330 * scale, 'w': w},
        {'y': -0.086, 'cx': side * 0.247, 'rx': 0.0335 * scale, 'rz': 0.0345 * scale, 'w': w},
    ]
    loft2(m, hand_rings, 14, region, weights=None, cap_bottom=True, cap_top=True,
          uv_fn=fn4, superellipse=0.82)

    # thenar pad at the thumb base and a small hypothenar pad give the palm volume
    ellipsoid2(m, (cx - side * 0.016 * scale, -0.192, 0.022 * scale),
               (0.0125 * scale, 0.0220 * scale, 0.0165 * scale), region, w,
               lat_seg=6, lon_seg=10, uv_fn=uv_skin)
    ellipsoid2(m, (cx - side * 0.004 * scale, -0.197, -0.030 * scale),
               (0.0110 * scale, 0.0230 * scale, 0.0105 * scale), region, w,
               lat_seg=5, lon_seg=8, uv_fn=uv_skin)

    fingers = [
        (0.0370, -0.218, 0.097, 0.0085, 'index', 0.006, 0.019),
        (0.0180, -0.219, 0.107, 0.0089, 'middle', 0.002, 0.025),
        (-0.0010, -0.218, 0.101, 0.0083, 'ring', -0.002, 0.026),
        (-0.0195, -0.215, 0.083, 0.0075, 'little', -0.008, 0.024),
    ]
    # small webs fill the V between adjacent finger roots just below the palm
    for i in range(3):
        zmid = (fingers[i][0] + fingers[i + 1][0]) * 0.5
        gap = abs(fingers[i][0] - fingers[i + 1][0]) * 0.50
        ellipsoid2(m, (cx - side * 0.008 * scale, -0.254, zmid),
                   (0.0058 * scale, 0.0070 * scale, gap * 0.82),
                   region, w, lat_seg=6, lon_seg=8, uv_fn=uv_skin)
    v_palm_end = len(m.pos)
    m.wrist_spans.append((v_start, v_palm_end, suffix))

    # four fingers rooted inside the palm, relaxed curl and rounded fingertips
    for z0, root_y, length, rad, name, splay, curl in fingers:
        pts, rads = [], []
        for k in range(9):
            t = k / 8.0
            x = cx - side * (0.0010 + 0.006 * t + curl * t * t) * scale
            y = root_y - (length * 0.90 * t - 0.010 * t * t) * scale
            z = (z0 + splay * t * t) * scale
            pts.append((x, y, z))
            prof = 0.82 + 0.28 * np.sin(np.pi * min(1.0, t * 2.0)) - 0.16 * t * t
            r = rad * scale * prof
            rads.append(max(0.0050 * scale, r))
        # rounded fingertip: two shrinking rings along the last direction
        dx, dy, dz = (pts[-1][0] - pts[-2][0], pts[-1][1] - pts[-2][1], pts[-1][2] - pts[-2][2])
        dl = max(1e-6, float(np.sqrt(dx * dx + dy * dy + dz * dz)))
        dx, dy, dz = dx / dl, dy / dl, dz / dl
        for step, rr in ((0.0042, 0.66), (0.0070, 0.28)):
            pts.append((pts[-1][0] + dx * step * scale, pts[-1][1] + dy * step * scale,
                        pts[-1][2] + dz * step * scale))
            rads.append(max(0.0022 * scale, rads[-1] * rr))
        v0 = len(m.pos)
        tube2(m, pts, rads, region, w, seg=8, cap=True, outward=(0, 0, 1),
              uv_fn=lambda t, a: uv_skin(a, 0.28 + 0.40 * t))
        if helpers:
            m.tag(v0, len(m.pos), name + suffix)

    # opposed thumb rooted deep in the palm and thenar pad, relaxed inward curl
    thumb = [
        (cx - side * 0.002 * scale, -0.170, 0.010 * scale),
        (cx - side * 0.011 * scale, -0.181, 0.023 * scale),
        (cx - side * 0.022 * scale, -0.196, 0.039 * scale),
        (cx - side * 0.030 * scale, -0.214, 0.050 * scale),
        (cx - side * 0.029 * scale, -0.234, 0.051 * scale),
        (cx - side * 0.023 * scale, -0.250, 0.047 * scale),
    ]
    trads = [0.0125 * scale, 0.0138 * scale, 0.0132 * scale, 0.0116 * scale,
             0.0098 * scale, 0.0068 * scale]
    tdx, tdy, tdz = (thumb[-1][0] - thumb[-2][0], thumb[-1][1] - thumb[-2][1],
                     thumb[-1][2] - thumb[-2][2])
    tdl = max(1e-6, float(np.sqrt(tdx * tdx + tdy * tdy + tdz * tdz)))
    tdx, tdy, tdz = tdx / tdl, tdy / tdl, tdz / tdl
    for step, rr in ((0.0042, 0.66), (0.0070, 0.28)):
        thumb.append((thumb[-1][0] + tdx * step * scale, thumb[-1][1] + tdy * step * scale,
                      thumb[-1][2] + tdz * step * scale))
        trads.append(max(0.0018 * scale, trads[-1] * rr))
    v0 = len(m.pos)
    tube2(m, thumb, trads, region, w, seg=8, cap=True, outward=(0, 0, 1),
          uv_fn=lambda t, a: uv_skin(a, 0.10 + 0.34 * t))
    if helpers:
        m.tag(v0, len(m.pos), 'thumb' + suffix)


def add_noah_glasses(m, hx=0.99, hz=0.93):
    w = [(HEAD, 1.0)]
    # round acetate frames seated on the nose bridge and resting on both ears
    y = 0.645
    z = 0.125 * (hz / 0.93)
    r = 0.0275
    eye_x = 0.0375 * hx
    for side in (1, -1):
        cx = side * eye_x
        oval_ring(m, (cx, y, z), r, r * 0.94, 0.0030, 'frame', w, seg=28, tube_seg=6)
        # slightly heavier top brow line
        pts = [(cx - side * r * 0.90, y + r * 0.56, z + 0.001),
               (cx, y + r * 0.82, z + 0.003),
               (cx + side * r * 0.90, y + r * 0.56, z + 0.001)]
        tube2(m, pts, 0.0031, 'frame', w, seg=6, cap=True, outward=(0, 0, 1))
        # lens: clear enough to keep the aligned eyes readable
        disc2(m, (cx, y, z - 0.0005), r * 0.88, 'tank', w, seg=24, axis='z', glass=True, ry=r * 0.84)
        # nose pad arm and clear pad touching the side of the nose bridge
        pad = [(cx - side * r * 0.55, y - 0.005, z - 0.004),
               (side * 0.012, y - 0.001, z - 0.006),
               (side * 0.0065, y + 0.002, z - 0.004)]
        tube2(m, pad, 0.0012, 'frame', w, seg=5, cap=True, outward=(0, 0, 1))
        ellipsoid2(m, (side * 0.0065, y + 0.002, z - 0.004), (0.0030, 0.0060, 0.0038),
                   'skin', w, lat_seg=5, lon_seg=8, uv_fn=lambda u, v: uv_skin(u, v))
        # temple arm: leaf hinge, straight to the ear, then hook down behind it
        arm = [(cx + side * (r + 0.001), y + 0.003, z),
               (side * 0.060, y + 0.004, 0.111),
               (side * 0.079, y + 0.005, 0.087),
               (side * 0.096, y + 0.006, 0.048),
               (side * 0.104, y + 0.007, 0.017),
               (side * 0.105, y - 0.001, 0.002),
               (side * 0.104, y - 0.015, -0.006)]
        tube2(m, arm, 0.0032, 'frame', w, seg=6, cap=True, outward=(side, 0, 0))
    # short saddle bridge arching over the nose bridge
    pts = [(-0.009, y + 0.003, z + 0.001), (-0.004, y + 0.008, z + 0.002),
           (0.004, y + 0.008, z + 0.002), (0.009, y + 0.003, z + 0.001)]
    tube2(m, pts, 0.0024, 'frame', w, seg=6, cap=True, outward=(0, 0, 1))


# Skull-fitted hair shell profile (already after the Noah head deform).
# y, half-width x, front z radius, back z radius around the crown axis z=0.004.
_NOAH_HAIR_PROFILE = [
    (0.640, 0.099, 0.104, 0.100), (0.660, 0.097, 0.108, 0.102),
    (0.680, 0.094, 0.110, 0.102), (0.700, 0.090, 0.108, 0.100),
    (0.720, 0.084, 0.105, 0.096), (0.740, 0.075, 0.097, 0.089),
    (0.755, 0.064, 0.084, 0.078), (0.768, 0.049, 0.064, 0.059),
    (0.778, 0.033, 0.044, 0.041), (0.785, 0.018, 0.025, 0.023),
    (0.790, 0.004, 0.006, 0.006),
]
_NOAH_HAIRLINE = [
    (-np.pi, 0.648), (-2.80, 0.653), (-2.40, 0.662), (-1.95, 0.672),
    (-1.57, 0.680), (-1.25, 0.694), (-0.95, 0.706), (-0.65, 0.724),
    (-0.40, 0.737), (-0.12, 0.734), (0.10, 0.730), (0.40, 0.725),
    (0.70, 0.719), (0.95, 0.711), (1.25, 0.697), (1.57, 0.681),
    (1.95, 0.671), (2.40, 0.661), (2.80, 0.652), (np.pi, 0.648),
]


def _noah_hairline_y(a):
    return _interp(a, _NOAH_HAIRLINE)


def _noah_hair_surface(a, y, off=0.0):
    rx = _interp(y, [(p[0], p[1]) for p in _NOAH_HAIR_PROFILE])
    rzf = _interp(y, [(p[0], p[2]) for p in _NOAH_HAIR_PROFILE])
    rzb = _interp(y, [(p[0], p[3]) for p in _NOAH_HAIR_PROFILE])
    ca, sa = np.cos(a), np.sin(a)
    blend = max(0.0, min(1.0, 0.5 + 0.5 * ca))
    rz = rzb + (rzf - rzb) * blend
    return ((rx + off) * sa, y, 0.004 + (rz + off) * ca)


def _add_noah_hair_base(m, w):
    """Opaque hair shell fitted to the skull, with a shaped front hairline."""
    seg = 40
    rows = 8
    top = 0.790
    idx = []
    for j in range(rows - 1):
        t = j / (rows - 1)
        ids = []
        for i in range(seg):
            a = -np.pi + 2.0 * np.pi * i / seg
            yb = _noah_hairline_y(a)
            y = yb + (top - yb) * t
            off = 0.0012
            ids.append(m.add_vert(_noah_hair_surface(a, y, off),
                                  uvp('hair', i / seg, 0.05 + 0.90 * t), w))
        idx.append(ids)
    for j in range(len(idx) - 1):
        lo, hi = idx[j], idx[j + 1]
        for i in range(seg):
            k = (i + 1) % seg
            m.add_quad(lo[i], lo[k], hi[k], hi[i])
    c = m.add_vert((0.0, top + 0.001, 0.004), uvp('hair', 0.5, 0.95), w)
    for i in range(seg):
        k = (i + 1) % seg
        m.add_face(idx[-1][i], idx[-1][k], c)


def add_noah_hair(m, hx=0.99, hz=0.93):
    """Tight opaque hair base with swept locks rooted into it."""
    w = [(HEAD, 1.0)]
    _add_noah_hair_base(m, w)

    def lock(pts, widths, thick, off=0.008, lifts=None):
        P = []
        for k, (a, y) in enumerate(pts):
            p = _noah_hair_surface(a, y, off)
            lift = 0.0 if lifts is None else (lifts[k] if isinstance(lifts, (list, tuple)) else lifts)
            P.append((p[0], p[1] + lift, p[2]))

        def outward(j, n, p):
            # radial normal of the fitted shell, biased slightly upward near the crown
            return (p[0] * 1.35, 0.38 * (p[1] - 0.700), (p[2] - 0.004) * 1.0)

        ribbon2(m, P, widths, thick, 'hair', w, outward=outward, seg=6,
                uv_rect=(0.0, 0.06, 1.0, 0.98))

    # side part on his right, broad fringe swept across to his left
    lock([(-0.64, 0.775), (-0.32, 0.774), (0.02, 0.765), (0.34, 0.751),
          (0.64, 0.732), (0.90, 0.706)],
         [0.018, 0.030, 0.034, 0.032, 0.026, 0.011], 0.0090, 0.007,
         [0.004, 0.008, 0.009, 0.007, 0.004, 0.000])
    # lower fringe layer drapes over the front hairline to the left temple
    lock([(-0.55, 0.744), (-0.25, 0.737), (0.05, 0.726), (0.35, 0.716),
          (0.62, 0.707), (0.82, 0.700)],
         [0.016, 0.026, 0.028, 0.024, 0.018, 0.008], 0.0075, 0.006,
         [0.002, 0.003, 0.003, 0.002, 0.001, 0.000])
    lock([(-0.22, 0.758), (0.12, 0.746), (0.42, 0.730), (0.68, 0.712),
          (0.86, 0.698)],
         [0.016, 0.026, 0.028, 0.021, 0.009], 0.0080, 0.006,
         [0.003, 0.004, 0.003, 0.001, 0.000])
    # raised quiff and crown layers falling back from the part
    lock([(-0.56, 0.774), (-0.26, 0.783), (0.08, 0.783), (0.42, 0.772),
          (0.74, 0.752)],
         [0.018, 0.028, 0.030, 0.026, 0.010], 0.0100, 0.008,
         [0.004, 0.011, 0.013, 0.009, 0.004])
    lock([(0.18, 0.780), (0.50, 0.777), (0.86, 0.762), (1.20, 0.740),
          (1.48, 0.712)],
         [0.015, 0.025, 0.025, 0.020, 0.008], 0.0085, 0.007,
         [0.006, 0.008, 0.006, 0.003, 0.000])
    lock([(-0.58, 0.768), (-0.86, 0.748), (-1.10, 0.722), (-1.24, 0.694)],
         [0.016, 0.024, 0.020, 0.009], 0.0080, 0.005,
         [0.003, 0.004, 0.002, 0.000])
    lock([(0.66, 0.764), (0.98, 0.744), (1.28, 0.719), (1.48, 0.692)],
         [0.015, 0.023, 0.020, 0.008], 0.0075, 0.005,
         [0.003, 0.004, 0.002, 0.000])
    lock([(-0.72, 0.760), (-1.04, 0.739), (-1.30, 0.714), (-1.48, 0.688)],
         [0.015, 0.022, 0.019, 0.008], 0.0075, 0.005,
         [0.003, 0.003, 0.001, 0.000])
    lock([(-0.06, 0.760), (0.24, 0.777), (0.58, 0.765), (0.94, 0.745),
          (1.30, 0.718)],
         [0.014, 0.022, 0.023, 0.019, 0.007], 0.0075, 0.006,
         [0.002, 0.005, 0.005, 0.002, 0.000])
    # back and nape layers end above the smooth shell edge so the nape stays clean
    back_angles = (-2.95, -2.62, -2.24, -np.pi, 2.24, 2.62, 2.95)
    for ba in back_angles:
        lock([(ba, 0.780), (ba, 0.752), (ba, 0.720), (ba, 0.692), (ba, 0.668)],
             [0.016, 0.027, 0.027, 0.023, 0.014], 0.0080, 0.0045,
             [0.004, 0.004, 0.002, 0.000, 0.000])
    for ba in (-2.40, -1.92, 1.92, 2.40):
        lock([(ba, 0.776), (ba, 0.748), (ba, 0.718), (ba, 0.692), (ba, 0.674)],
             [0.015, 0.024, 0.023, 0.020, 0.013], 0.0075, 0.0045,
             [0.004, 0.004, 0.002, 0.000, 0.000])
    # short sideburn wedges in front of the ears
    for side_angle in (-1.33, 1.33):
        lock([(side_angle, 0.700), (side_angle, 0.686), (side_angle, 0.670),
              (side_angle, 0.656)],
             [0.014, 0.012, 0.008, 0.004], 0.0048, 0.0020)


def build_noah(m, q, labels):
    cfg = P2_DEFS['noah']['deform']
    _retarget_face(m, q, cfg, labels=labels, brow_deform=_noah_brow_deform)
    add_neck_human(m, scale=1.0)
    add_noah_hoodie(m)
    add_noah_jeans(m)
    for side in (1, -1):
        add_boot(m, side, style='sneaker', region='shoe', cuff_region='rib', sole_region='sole',
                 toe_region='tank')
    add_noah_glasses(m, hx=cfg['head_x'], hz=cfg['head_z'])
    add_noah_hair(m, hx=cfg['head_x'], hz=cfg['head_z'])
    add_noah_face_details(m)


def add_noah_face_details(m):
    """Deliberate eyelid rims that sit on the eyeballs and stay clear of the iris."""
    w = [(HEAD, 1.0)]
    for side in (1, -1):
        cx = side * 0.0402
        # upper lid fold hugging the top of the eyeball, not crossing the pupil
        upper = [(cx - side * 0.0165, 0.650, 0.099),
                 (cx - side * 0.0080, 0.658, 0.108),
                 (cx + side * 0.0080, 0.658, 0.108),
                 (cx + side * 0.0165, 0.650, 0.099)]
        tube2(m, upper, 0.0019, 'skin', w, seg=6, cap=True, outward=(0, 0, 1),
              uv_fn=lambda t, a: uv_skin(a, 0.18 + 0.25 * t))
        # soft lower lid rim keeps the eye opening shaped like an almond
        lower = [(cx - side * 0.0145, 0.633, 0.098),
                 (cx - side * 0.0060, 0.628, 0.105),
                 (cx + side * 0.0060, 0.628, 0.105),
                 (cx + side * 0.0145, 0.633, 0.098)]
        tube2(m, lower, 0.0013, 'skin', w, seg=5, cap=True, outward=(0, 0, 1),
              uv_fn=lambda t, a: uv_skin(a, 0.22 + 0.22 * t))


# ================================================================== RIOT REX
RIOT_VEST_PROFILE = [
    (0.010, 0.183, 0.131, 0.40), (0.080, 0.185, 0.131, 0.42), (0.160, 0.191, 0.134, 0.43),
    (0.240, 0.201, 0.139, 0.45), (0.320, 0.210, 0.143, 0.46), (0.385, 0.212, 0.142, 0.45),
    (0.425, 0.202, 0.137, 0.43), (0.448, 0.172, 0.124, 0.41),
]


def _vest_vals(y):
    ys = [p[0] for p in RIOT_VEST_PROFILE]
    if y <= ys[0]:
        return RIOT_VEST_PROFILE[0][1:]
    if y >= ys[-1]:
        return RIOT_VEST_PROFILE[-1][1:]
    for i in range(len(ys) - 1):
        if ys[i] <= y <= ys[i + 1]:
            t = (y - ys[i]) / (ys[i + 1] - ys[i])
            a, b = RIOT_VEST_PROFILE[i], RIOT_VEST_PROFILE[i + 1]
            return tuple(a[k] + (b[k] - a[k]) * t for k in (1, 2, 3))
    return RIOT_VEST_PROFILE[-1][1:]


def add_riot_vest(m):
    w_t = lambda y=0.3: w_torso_y(y)
    outer = []
    for y, rx, rz, gap in RIOT_VEST_PROFILE:
        outer.append({'y': y, 'rx': rx, 'rz': rz, 'w': w_torso_y(y), 'a0': gap, 'a1': 2 * np.pi - gap,
                      'p': (y, rx, rz, gap)})
    loft2(m, outer, 24, 'leather', weights=None, arc='ring', superellipse=0.86,
          uv_fn=lambda u, v, r, i: uvp('leather', u, 0.05 + 0.92 * v))
    inner = []
    for y, rx, rz, gap in RIOT_VEST_PROFILE:
        inner.append({'y': y, 'rx': rx - 0.010, 'rz': rz - 0.010, 'w': w_torso_y(y),
                      'a0': gap + 0.025, 'a1': 2 * np.pi - gap - 0.025})
    loft2(m, inner, 24, 'rib', weights=None, arc='ring', superellipse=0.86,
          uv_fn=lambda u, v, r, i: uvp('rib', u, 0.10 + 0.55 * v))

    # folded lapels along the opening, 4 panels each side
    for side in (1, -1):
        ys = [0.435, 0.360, 0.275, 0.190, 0.095]
        edge, outer_e = [], []
        for y in ys:
            rx, rz, gap = _vest_vals(y)
            a = gap if side > 0 else 2 * np.pi - gap
            x, z = rx * np.sin(a), rz * np.cos(a)
            edge.append((x, y, z + 0.007))
            out_x = side * (0.046 + 0.010 * (0.435 - y))
            outer_e.append((x + out_x, y - 0.006, z + 0.014))
        for i in range(len(ys) - 1):
            p0, p1 = edge[i], edge[i + 1]
            o0, o1 = outer_e[i], outer_e[i + 1]
            corners = [p0, o0, o1, p1]
            if side < 0:
                corners = [corners[1], corners[0], corners[3], corners[2]]
            panel2(m, corners, 'leather', w_torso_y((ys[i] + ys[i + 1]) * 0.5),
                   uv_rect=(0.08, 0.15, 0.92, 0.85), double=True)
        # lapel edge piping
        tube2(m, outer_e, 0.0038, 'leather2', w_torso_y(0.27), seg=5, cap=True, outward=(0, 0, 1))
        # studs along the lapel
        for i, y in enumerate((0.408, 0.342, 0.268, 0.198, 0.132)):
            rx, rz, gap = _vest_vals(y)
            a = gap if side > 0 else 2 * np.pi - gap
            x = rx * np.sin(a) + side * 0.024
            z = rz * np.cos(a) + 0.021
            ellipsoid2(m, (x, y, z), (0.0085, 0.0085, 0.0060), 'metal', w_torso_y(y), lat_seg=5, lon_seg=8)

    # collar around the back and sides of the neck
    collar = [
        {'y': 0.438, 'rx': 0.148, 'rz': 0.118, 'cz': -0.012, 'w': [(TORSO, 1.0)], 'a0': 0.92, 'a1': 5.36},
        {'y': 0.478, 'rx': 0.134, 'rz': 0.108, 'cz': -0.014, 'w': [(TORSO, 1.0)], 'a0': 0.92, 'a1': 5.36},
        {'y': 0.502, 'rx': 0.122, 'rz': 0.100, 'cz': -0.012, 'w': [(TORSO, 1.0)], 'a0': 1.02, 'a1': 5.26},
    ]
    loft2(m, collar, 16, 'leather', weights=None, arc='ring', superellipse=0.9,
          uv_fn=lambda u, v, r, i: uvp('leather', u, 0.10 + 0.45 * v))
    # thick armhole bindings riding over the bare shoulder
    for side in (1, -1):
        c = (side * 0.193, 0.386, 0.0)
        oval_ring(m, c, 0.067, 0.078, 0.0085, 'leather', [(TORSO, 1.0)], seg=26, tube_seg=7, axis='x')
        oval_ring(m, (side * 0.200, 0.386, 0.0), 0.068, 0.079, 0.0032, 'leather2', [(TORSO, 1.0)],
                  seg=26, tube_seg=5, axis='x')
        # studs on the binding
        for a in (0.20, 1.40, 2.55, 3.72):
            p = (side * 0.193, 0.386 + 0.067 * np.cos(a), 0.078 * np.sin(a))
            ellipsoid2(m, p, (0.0065, 0.0065, 0.0065), 'metal', [(TORSO, 1.0)], lat_seg=4, lon_seg=6)
        # shoulder bridge from collar to armhole top
        pts = [(side * 0.108, 0.474, 0.030), (side * 0.150, 0.462, 0.016), (side * 0.190, 0.452, 0.0)]
        tube2(m, pts, 0.012, 'leather', [(TORSO, 1.0)], seg=7, cap=True, outward=(0, 1, 0))
        # small shoulder stud spike (attached, not a floating ball)
        base = (side * 0.170, 0.470, 0.0)
        tube2(m, [base, (side * 0.174, 0.496, 0.0)], [0.010, 0.002], 'metal', [(TORSO, 1.0)], seg=6, cap=True)

    # stitched back patch (crimson cloth with X stitch and corner rivets)
    yc = 0.300
    rx, rz, gap = _vest_vals(yc)
    zb = -rz - 0.013
    panel2(m, [(-0.074, 0.372, zb), (0.074, 0.372, zb), (0.068, 0.232, zb + 0.004), (-0.068, 0.232, zb + 0.004)],
           'rib', w_torso_y(yc), uv_rect=(0.05, 0.08, 0.95, 0.92), double=True)
    # border stitches
    for a, b in (((-0.074, 0.372), (0.074, 0.372)), ((0.074, 0.372), (0.068, 0.232)),
                 ((0.068, 0.232), (-0.068, 0.232)), ((-0.068, 0.232), (-0.074, 0.372))):
        tube2(m, [(a[0], a[1], zb - 0.002), (b[0], b[1], zb - 0.002)], 0.0030, 'leather2',
              w_torso_y(yc), seg=5, cap=True, outward=(0, 0, -1))
    # stitched dark cross / crossed bones motif
    for p0, p1 in (((-0.040, 0.340), (0.040, 0.266)), ((0.040, 0.340), (-0.040, 0.266))):
        tube2(m, [(p0[0], p0[1], zb - 0.006), (p1[0], p1[1], zb - 0.006)], 0.0068, 'leather2',
              w_torso_y(yc), seg=6, cap=True, outward=(0, 0, -1))
    for x, y in ((-0.074, 0.372), (0.074, 0.372), (0.068, 0.232), (-0.068, 0.232)):
        ellipsoid2(m, (x, y, zb - 0.006), (0.007, 0.007, 0.005), 'metal', w_torso_y(yc), lat_seg=4, lon_seg=6)

    # belt, buckle, studs and hip chain
    belt_rings = [
        {'y': 0.035, 'rx': 0.187, 'rz': 0.143, 'w': blend((PELVIS, 0.55), (TORSO, 0.45))},
        {'y': 0.050, 'rx': 0.191, 'rz': 0.146, 'w': blend((PELVIS, 0.55), (TORSO, 0.45))},
        {'y': 0.066, 'rx': 0.188, 'rz': 0.143, 'w': blend((PELVIS, 0.55), (TORSO, 0.45))},
    ]
    loft2(m, belt_rings, 24, 'leather2', weights=None, cap_bottom=False, cap_top=False, superellipse=0.88,
          uv_rect=(0.0, 0.35, 1.0, 0.65))
    wb = blend((PELVIS, 0.55), (TORSO, 0.45))
    box2(m, (0.0, 0.051, 0.151), (0.050, 0.042, 0.012), 'metal', wb)
    box2(m, (0.0, 0.051, 0.158), (0.030, 0.024, 0.008), 'leather2', wb)
    for i in range(10):
        a = 0.55 + i * (2 * np.pi - 1.10) / 9
        x = 0.189 * np.sin(a)
        z = 0.145 * np.cos(a)
        ellipsoid2(m, (x, 0.051, z), (0.0065, 0.0065, 0.0060), 'metal', wb, lat_seg=4, lon_seg=6)
    # chain swag on his right hip
    pts = [(-0.132, 0.040, 0.132), (-0.152, 0.008, 0.127), (-0.158, -0.030, 0.121),
           (-0.148, -0.062, 0.116), (-0.128, -0.072, 0.120), (-0.116, -0.046, 0.126),
           (-0.116, -0.010, 0.132), (-0.122, 0.015, 0.135)]
    tube2(m, pts, 0.0045, 'metal', [(PELVIS, 1.0)], seg=6, cap=True, outward=(0, 0, 1))


def _curved_patch(m, side, cx, y0, y1, hw, zc, region, stitch_reg, bulge=0.006):
    """A flat cloth repair patch bent to sit on the trouser leg, with a
    stitched border and crossed repair stitches (no protruding pad)."""
    n = len(m.pos)
    cols = (-hw, 0.0, hw)
    rows = (y0, y1)
    grid = []
    for y in rows:
        row = []
        for dx in cols:
            x = side * cx + dx
            z = zc - bulge * (abs(dx) / hw) ** 1.5
            w = w_leg_y(y, side)
            row.append(m.add_vert((x, y, z), uvp(region, 0.5 + 0.45 * dx / hw, 0.08 + 0.84 * (y - y0) / (y1 - y0)), w))
        grid.append(row)
    for j in range(2):
        for i in range(2):
            m.add_quad(grid[0][i], grid[0][i + 1], grid[1][i + 1], grid[1][i])
    wm = w_leg_y((y0 + y1) * 0.5, side)
    def zz(dx):
        return zc - bulge * (abs(dx) / hw) ** 1.5 + 0.0025
    # stitched border
    top = [(side * cx + dx, y1, zz(dx)) for dx in cols]
    bot = [(side * cx + dx, y0, zz(dx)) for dx in cols]
    left = [(side * cx - hw, y, zc - bulge + 0.0025) for y in (y0, y1)]
    right = [(side * cx + hw, y, zc - bulge + 0.0025) for y in (y0, y1)]
    for pts in (top, bot, left, right):
        tube2(m, pts, 0.0022, stitch_reg, wm, seg=5, cap=True, outward=(0, 0, 1))
    # crossed repair stitches in the middle
    cy = (y0 + y1) * 0.5
    h = (y1 - y0) * 0.24
    hw2 = hw * 0.52
    for s in (1, -1):
        pts = [(side * cx - hw2 * s, cy - h, zz(-hw2 * s)), (side * cx, cy, zz(0.0) + 0.0006),
               (side * cx + hw2 * s, cy + h, zz(hw2 * s))]
        tube2(m, pts, 0.0022, stitch_reg, wm, seg=5, cap=True, outward=(0, 0, 1))
    # four corner bar tacks
    for dx, yy in ((-hw * 0.72, y0 + (y1 - y0) * 0.20), (hw * 0.72, y0 + (y1 - y0) * 0.20),
                   (-hw * 0.72, y0 + (y1 - y0) * 0.80), (hw * 0.72, y0 + (y1 - y0) * 0.80)):
        pz = zz(dx)
        tube2(m, [(side * cx + dx - 0.006, yy, pz), (side * cx + dx + 0.006, yy, pz)], 0.0020, stitch_reg,
              w_leg_y(yy, side), seg=4, cap=True, outward=(0, 0, 1))


def add_riot_pants(m):
    seat = [
        {'y': -0.168, 'rx': 0.128, 'rz': 0.090, 'w': [(PELVIS, 1.0)]},
        {'y': -0.140, 'rx': 0.150, 'rz': 0.108, 'w': [(PELVIS, 1.0)]},
        {'y': -0.090, 'rx': 0.161, 'rz': 0.116, 'w': [(PELVIS, 1.0)]},
        {'y': -0.030, 'rx': 0.166, 'rz': 0.120, 'w': [(PELVIS, 1.0)]},
        {'y': 0.026, 'rx': 0.164, 'rz': 0.117, 'w': w_torso_y(0.026)},
        {'y': 0.062, 'rx': 0.154, 'rz': 0.109, 'w': w_torso_y(0.062)},
    ]
    loft2(m, seat, 20, 'denim', weights=None, cap_bottom=True, cap_top=True, superellipse=0.9,
          uv_fn=lambda u, v, r, i: uvp('denim', u, 0.03 + 0.50 * v))
    for side in (1, -1):
        spec = [
            (-0.900, 0.108, 0.056, 0.061), (-0.850, 0.108, 0.060, 0.065),
            (-0.760, 0.108, 0.067, 0.072), (-0.660, 0.108, 0.076, 0.081),
            (-0.590, 0.108, 0.080, 0.085), (-0.535, 0.107, 0.076, 0.081),
            (-0.490, 0.107, 0.072, 0.077), (-0.440, 0.106, 0.078, 0.083),
            (-0.350, 0.103, 0.086, 0.091), (-0.250, 0.100, 0.092, 0.097),
            (-0.160, 0.097, 0.096, 0.102), (-0.090, 0.094, 0.095, 0.101),
            (-0.045, 0.089, 0.085, 0.096), (-0.020, 0.087, 0.068, 0.084),
        ]
        rings = []
        for y, cx, rx, rz in spec:
            w = w_leg_y(y, side)
            if y > -0.10:
                t = smooth(-0.04, -0.13, y)
                w = blend((PELVIS, 0.42 * (1 - t)), (THIGH_L if side > 0 else THIGH_R, 0.58 + 0.42 * t))
            rings.append({'y': y, 'cx': side * cx, 'rx': rx, 'rz': rz, 'w': w})
        rings.sort(key=lambda r: r['y'])
        loft2(m, rings, 16, 'denim', weights=None, cap_bottom=True, cap_top=True, superellipse=0.93,
              uv_fn=lambda u, v, r, i: uvp('denim', u, 0.16 + 0.82 * v))

    # distressed patches, deliberately asymmetric and stitched flush to the cloth:
    # left knee crimson repair, right thigh bandage-cloth repair
    _curved_patch(m, 1, 0.107, -0.530, -0.470, 0.030, 0.085, 'rib', 'tank', bulge=0.006)
    _curved_patch(m, -1, 0.103, -0.340, -0.250, 0.028, 0.103, 'tank', 'leather2', bulge=0.007)
    # thigh strap with buckle on the left leg, below the patch
    side = 1
    wt = w_leg_y(-0.375, side)
    loft2(m, [{'y': -0.388, 'cx': 0.103, 'rx': 0.084, 'rz': 0.089, 'w': wt},
              {'y': -0.360, 'cx': 0.103, 'rx': 0.085, 'rz': 0.090, 'w': wt}],
          16, 'leather2', weights=None, cap_bottom=False, cap_top=False, superellipse=0.93)
    box2(m, (0.181, -0.374, 0.020), (0.014, 0.030, 0.026), 'metal', wt)


def add_riot_wristbands(m):
    for side in (1, -1):
        arm = ARM_LL if side > 0 else ARM_LR
        w = [(arm, 1.0)]
        cx = side * 0.250
        if side > 0:
            # left wrist: three crimson wraps with pyramid studs (thick, punk)
            for y, r in ((-0.070, 0.047), (-0.092, 0.049), (-0.114, 0.048)):
                loft2(m, [{'y': y - 0.012, 'cx': cx, 'rx': r, 'rz': r * 1.04, 'w': w},
                          {'y': y, 'cx': cx, 'rx': r + 0.003, 'rz': r * 1.04 + 0.003, 'w': w},
                          {'y': y + 0.012, 'cx': cx, 'rx': r, 'rz': r * 1.04, 'w': w}],
                      14, 'rib', weights=None, cap_bottom=False, cap_top=False, superellipse=0.92,
                      uv_fn=lambda u, v, rr, i: uvp('rib', u, 0.10 + 0.35 * v))
            for y in (-0.070, -0.092, -0.114):
                for a in (-0.55, 0.0, 0.55):
                    px = cx + side * (0.050 * np.cos(a) * 0.3)
                    # studs on the outer face of the forearm
                    ang = a
                    ellipsoid2(m, (cx + side * 0.046 * np.cos(ang), y, 0.050 * np.sin(ang)), (0.0085, 0.0085, 0.0085),
                               'metal', w, lat_seg=4, lon_seg=6)
        else:
            # right wrist: clean bandage wrap, two leather straps and a buckle
            loft2(m, [{'y': -0.128, 'cx': cx, 'rx': 0.043, 'rz': 0.045, 'w': w},
                      {'y': -0.112, 'cx': cx, 'rx': 0.047, 'rz': 0.049, 'w': w},
                      {'y': -0.080, 'cx': cx, 'rx': 0.050, 'rz': 0.052, 'w': w},
                      {'y': -0.052, 'cx': cx, 'rx': 0.048, 'rz': 0.050, 'w': w},
                      {'y': -0.040, 'cx': cx, 'rx': 0.044, 'rz': 0.046, 'w': w}],
                  14, 'tank', weights=None, cap_bottom=True, cap_top=True, superellipse=0.92,
                  uv_fn=lambda u, v, rr, i: uvp('tank', u, 0.10 + 0.55 * v))
            for y in (-0.062, -0.102):
                loft2(m, [{'y': y - 0.009, 'cx': cx, 'rx': 0.050, 'rz': 0.052, 'w': w},
                          {'y': y + 0.009, 'cx': cx, 'rx': 0.050, 'rz': 0.052, 'w': w}],
                      14, 'leather2', weights=None, cap_bottom=False, cap_top=False, superellipse=0.92)
                box2(m, (cx - 0.047, y, 0.022), (0.011, 0.024, 0.022), 'metal', w)


def add_riot_choker(m):
    w = w_neck(0.490)
    ring_tube(m, (0.0, 0.492, 0.0), 0.058, 0.0105, 'leather', w, axis='y', seg=22, tube_seg=7)
    for a in (-0.62, 0.0, 0.62):
        x = 0.060 * np.sin(a)
        z = 0.060 * np.cos(a)
        ellipsoid2(m, (x, 0.492, z + 0.004), (0.007, 0.007, 0.0055), 'metal', w, lat_seg=4, lon_seg=6)
    # short broken chain hanging from the front ring
    pts = [(0.0, 0.484, 0.066), (0.0, 0.452, 0.074), (0.010, 0.420, 0.086)]
    tube2(m, pts, 0.0032, 'metal', w_neck(0.46), seg=5, cap=True, outward=(0, 0, 1))


def add_riot_mohawk(m, hx=0.88, hz=0.94):
    w = [(HEAD, 1.0)]
    # shaved sides and back, with a clear V hairline that stays above the brows
    add_hair_cap(m, hx=hx, hz=hz, low=0.668, top=0.792, opening=1.20, scale=0.985, region='skin',
                 uv_fn=lambda u, v: uv_stubble(u, 0.02 + 0.96 * v))
    # small stubble sideburn
    for side in (1, -1):
        pts = [(side * 0.092, 0.728, 0.036), (side * 0.098, 0.696, 0.024), (side * 0.096, 0.668, 0.016)]
        ribbon2(m, pts, [0.010, 0.011, 0.004], 0.004, 'skin', w, outward=(side, 0, 0), seg=6,
                uv_fn=lambda t, a: uv_stubble(a, 0.1 + 0.5 * t))
    # low crest ridge rooted on the crown behind the hairline
    ridge = [(0.0, 0.766, 0.060), (0.0, 0.790, 0.050), (0.0, 0.812, 0.020),
             (0.0, 0.822, -0.020), (0.0, 0.812, -0.060), (0.0, 0.786, -0.094), (0.0, 0.748, -0.112)]
    ribbon2(m, ridge, [0.026, 0.032, 0.034, 0.034, 0.032, 0.026, 0.016],
            [0.020, 0.028, 0.030, 0.030, 0.028, 0.022, 0.014], 'hair', w, outward=(0, 0, 1), seg=8)
    # swept-back blade spikes, roots at/behind the crown, tips clear of the eyes
    blades = [
        # root_y, root_z, tip_y, tip_z, half_w (x), half_t (z), lean_x
        (0.790, 0.058, 0.902, 0.050, 0.019, 0.024, 0.002),
        (0.800, 0.048, 0.945, 0.030, 0.022, 0.028, -0.004),
        (0.812, 0.032, 0.982, 0.006, 0.025, 0.032, 0.004),
        (0.818, 0.012, 1.004, -0.018, 0.027, 0.034, -0.003),
        (0.818, -0.010, 1.008, -0.042, 0.027, 0.034, 0.004),
        (0.810, -0.032, 0.992, -0.070, 0.025, 0.032, -0.004),
        (0.798, -0.054, 0.965, -0.102, 0.023, 0.030, 0.003),
        (0.780, -0.076, 0.930, -0.134, 0.020, 0.026, -0.003),
        (0.758, -0.094, 0.880, -0.158, 0.017, 0.023, 0.001),
    ]
    for ry, rz, ty, tz, hw, ht, lx in blades:
        my = ry + (ty - ry) * 0.52
        mz = rz + (tz - rz) * 0.34
        pts = [(lx * -0.5, ry, rz), (lx * 0.4, ry + (my - ry) * 0.75, rz + (mz - rz) * 0.7),
               (lx, my, mz), (lx * 1.1, my + (ty - my) * 0.58, mz + (tz - mz) * 0.60), (lx * 0.8, ty, tz)]
        ribbon2(m, pts, [hw * 0.82, hw, hw, hw * 0.62, 0.0030], [ht * 0.7, ht * 0.95, ht, ht * 0.66, 0.003],
                'hair', w, outward=(0, 0, 1), seg=7, uv_rect=(0.0, 0.08, 1.0, 0.96))
    # two short side tufts at the back of the crest for a ragged silhouette
    for side in (1, -1):
        pts = [(side * 0.012, 0.790, -0.046), (side * 0.026, 0.850, -0.078), (side * 0.036, 0.892, -0.112)]
        ribbon2(m, pts, [0.014, 0.015, 0.003], [0.015, 0.013, 0.003], 'hair', w, outward=(0, 0, 1), seg=6)
    # flanking crown fins: give the crest a three-spike silhouette from the front
    for side in (1, -1):
        for ry, rz, ty, tz, hw, ht in ((0.812, 0.020, 0.946, 0.012, 0.017, 0.022),
                                        (0.806, -0.012, 0.970, -0.022, 0.018, 0.024)):
            pts = [(side * 0.016, ry, rz), (side * 0.028, ry + (ty - ry) * 0.30, rz + (tz - rz) * 0.25),
                   (side * 0.042, ry + (ty - ry) * 0.56, rz + (tz - rz) * 0.52), (side * 0.048, ty, tz)]
            ribbon2(m, pts, [hw * 0.92, hw, hw * 0.66, 0.003], [ht * 0.82, ht, ht * 0.62, 0.003],
                    'hair', w, outward=(0, 0, 1), seg=7, uv_rect=(0.0, 0.08, 1.0, 0.96))


def add_riot_piercings(m, hx=0.88, hz=0.94):
    w = [(HEAD, 1.0)]
    # nose ring on his left nostril
    ring_tube(m, (0.026 * hx / 0.88, 0.612, 0.133), 0.0080, 0.0024, 'metal', w, axis='z', seg=16, tube_seg=5)
    # lip ring on the right side of the sneer
    ring_tube(m, (-0.028, 0.568, 0.132), 0.0060, 0.0022, 'metal', w, axis='z', seg=14, tube_seg=5)
    ellipsoid2(m, (-0.028, 0.562, 0.134), (0.0065, 0.0065, 0.0055), 'metal', w, lat_seg=4, lon_seg=6)
    # eyebrow bar through his left brow
    pts = [(0.044, 0.680, 0.091), (0.060, 0.688, 0.100)]
    tube2(m, pts, 0.0030, 'metal', w, seg=5, cap=True, outward=(0, 1, 1))
    ellipsoid2(m, (0.044, 0.680, 0.093), (0.0050, 0.0050, 0.0050), 'metal', w, lat_seg=4, lon_seg=6)
    ellipsoid2(m, (0.060, 0.688, 0.102), (0.0050, 0.0050, 0.0050), 'metal', w, lat_seg=4, lon_seg=6)
    # ear rings on both ears
    for side in (1, -1):
        ring_tube(m, (side * 0.095, 0.626, 0.006), 0.0090, 0.0026, 'metal', w, axis='x', seg=14, tube_seg=5)
    # small brow stud for balance
    ellipsoid2(m, (-0.046, 0.682, 0.100), (0.0055, 0.0055, 0.0045), 'metal', w, lat_seg=4, lon_seg=6)


def build_riot(m, q, labels):
    cfg = P2_DEFS['riot-rex']['deform']
    _retarget_face(m, q, cfg, keep={'torso', 'head', 'head_side', 'nose'}, labels=labels)
    add_neck_human(m, scale=1.04, top=0.615)
    # bare arms with a blended shoulder cap and armpit gusset
    for side in (1, -1):
        add_bare_arm(m, side, region='skin', radius_scale=1.03, y_bottom=-0.100)
        add_hand(m, side, pose='relaxed', scale=1.025, region='skin', helpers=True)
    add_riot_vest(m)
    add_riot_pants(m)
    for side in (1, -1):
        add_boot(m, side, style='combat', region='shoe', cuff_region='leather2', sole_region='sole',
                 toe_region='shoe', shaft_top=-0.535)
    add_riot_wristbands(m)
    add_riot_choker(m)
    add_riot_mohawk(m, hx=cfg['head_x'], hz=cfg['head_z'])
    add_riot_piercings(m, hx=cfg['head_x'], hz=cfg['head_z'])
