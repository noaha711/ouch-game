"""Shared geometry helpers for the Phase 2 art-standard flyers.

Everything here is original procedural geometry built on the existing
eleven-bone OUCH skeleton.  All UVs point into hero_phase2_atlas.P2_REGIONS.
"""
import numpy as np

from hero_mesh import (
    PELVIS, TORSO, HEAD, ARM_UL, ARM_LL, ARM_UR, ARM_LR,
    THIGH_L, SHIN_L, THIGH_R, SHIN_R, blend, tube_path,
)
from hero_v2_parts import (
    loft, ellipsoid_custom, tube, panel, box, disc, ring_tube, spike,
    clamp, smooth, w_torso_y, w_leg_y, w_arm_y, w_shoulder, w_neck_y,
)
from hero_phase2_atlas import uvp


# ------------------------------------------------------------------ UV helpers
def uv_skin(u, v):
    # stay below the stubble sub-rect at the top of the skin strip
    return uvp('skin', u, 0.36 + 0.63 * v)


def _tuv(region, u=1.0, v=1.0, u0=0.0, v0=0.0):
    def fn(t, a):
        return uvp(region, u0 + u * a, v0 + v * t)
    return fn


# ------------------------------------------------------------------ primitives
def loft2(mesh, rings, seg, region, weights=None, arc=None, cap_bottom=False, cap_top=False,
          superellipse=1.0, uv_fn=None, u_scale=1.0, v_scale=1.0, v0=0.0, phase=0.0, uv_rect=None):
    if uv_rect is not None:
        u0, vv0, u1, vv1 = uv_rect
        uv_fn = lambda u, v, r, i: uvp(region, u0 + (u1 - u0) * u, vv0 + (vv1 - vv0) * v)
    if uv_fn is None:
        uv_fn = lambda u, v, r, i: uvp(region, u * u_scale, v0 + v * v_scale)
    return loft(mesh, rings, seg, region, weights=weights, arc=arc, cap_bottom=cap_bottom,
                cap_top=cap_top, superellipse=superellipse, uv_fn=uv_fn, phase=phase)


def ellipsoid2(mesh, center, radii, region, weights, lat_seg=7, lon_seg=12,
               lat_range=(-np.pi / 2, np.pi / 2), lon_range=(0.0, np.pi * 2),
               wfn=None, uv_fn=None, glass=False, uv_rect=(0.0, 0.0, 1.0, 1.0)):
    u0, v0, u1, v1 = uv_rect
    if uv_fn is None:
        uv_fn = lambda u, v: uvp(region, u0 + (u1 - u0) * u, v0 + (v1 - v0) * v)
    return ellipsoid_custom(mesh, center, radii, region, weights, lat_seg=lat_seg,
                            lon_seg=lon_seg, lat_range=lat_range, lon_range=lon_range,
                            wfn=wfn, uv_fn=uv_fn, glass=glass)


def tube2(mesh, pts, radii, region, weights, seg=8, closed=False, cap=True, outward=None,
          glass=False, uv_fn=None, u_rect=(0.0, 1.0), v_rect=(0.0, 1.0), cap_start=None, cap_end=None,
          uv_rect=None):
    if uv_rect is not None:
        u_rect = (uv_rect[0], uv_rect[2])
        v_rect = (uv_rect[1], uv_rect[3])
    pts = [np.array(p, dtype=float) for p in pts]
    n = len(pts)
    if uv_fn is None:
        u0, u1 = u_rect
        v0, v1 = v_rect
        def uv_fn(t, a):
            return uvp(region, u0 + (u1 - u0) * a, v0 + (v1 - v0) * t)
    # normalise the many weight conventions into a per-point list
    if callable(weights):
        ws = [weights(i, n, pts[i]) for i in range(n)]
    elif isinstance(weights, list) and weights and isinstance(weights[0], (list, tuple)) and not isinstance(weights[0], int):
        if weights and isinstance(weights[0][0], (int, np.integer)):
            ws = [weights] * n
        else:
            ws = [weights[min(i, len(weights) - 1)] for i in range(n)]
    else:
        ws = [weights] * n
    cs = cap if cap_start is None else cap_start
    ce = cap if cap_end is None else cap_end
    return tube_path(mesh, pts, radii, radii, seg, uv_fn, ws, outward=outward,
                    closed=closed, cap_start=cs, cap_end=ce, glass=glass)


def ribbon2(mesh, pts, widths, thickness, region, weights, outward=(0, 0, 1), seg=8,
            closed=False, cap=True, uv_fn=None, u_rect=(0.0, 1.0), v_rect=(0.0, 1.0), uv_rect=None):
    """A flat woven lock / strap: wide across its normal binormal, thin in depth."""
    if uv_rect is not None:
        u_rect = (uv_rect[0], uv_rect[2])
        v_rect = (uv_rect[1], uv_rect[3])
    pts = [np.array(p, dtype=float) for p in pts]
    n = len(pts)
    ws = [weights] * n if not callable(weights) else [weights(i, n, pts[i]) for i in range(n)]
    if uv_fn is None:
        u0, u1 = u_rect
        v0, v1 = v_rect
        uv_fn = lambda t, a: uvp(region, u0 + (u1 - u0) * a, v0 + (v1 - v0) * t)
    return tube_path(mesh, pts, widths, thickness, seg, uv_fn, ws, outward=outward,
                     closed=closed, cap_start=cap, cap_end=cap)


def panel2(mesh, corners, region, weights, uv_rect=(0.0, 0.0, 1.0, 1.0), double=False):
    u0, v0, u1, v1 = uv_rect
    uvs = [(u0, v1), (u1, v1), (u1, v0), (u0, v0)]
    ids = []
    for p, (u, v) in zip(corners, uvs):
        ids.append(mesh.add_vert(p, uvp(region, u, v), weights))
    mesh.add_quad(ids[0], ids[1], ids[2], ids[3])
    if double:
        mesh.add_quad(ids[3], ids[2], ids[1], ids[0])
    return ids


def box2(mesh, center, size, region, weights, uv_rect=(0.0, 0.0, 1.0, 1.0), rot_y=0.0, uv_scale=1.0):
    cx, cy, cz = center
    sx, sy, sz = size[0] / 2, size[1] / 2, size[2] / 2
    c, s = np.cos(rot_y), np.sin(rot_y)
    def P(x, y, z):
        return (cx + x * c + z * s, cy + y, cz - x * s + z * c)
    spec = [
        ([P(-sx, -sy, sz), P(sx, -sy, sz), P(sx, sy, sz), P(-sx, sy, sz)], (0, 0, 1, 1)),
        ([P(sx, -sy, -sz), P(-sx, -sy, -sz), P(-sx, sy, -sz), P(sx, sy, -sz)], (0, 0, 1, 1)),
        ([P(sx, -sy, sz), P(sx, -sy, -sz), P(sx, sy, -sz), P(sx, sy, sz)], (0, 0, 1, 1)),
        ([P(-sx, -sy, -sz), P(-sx, -sy, sz), P(-sx, sy, sz), P(-sx, sy, -sz)], (0, 0, 1, 1)),
        ([P(-sx, sy, sz), P(sx, sy, sz), P(sx, sy, -sz), P(-sx, sy, -sz)], (0, 0, 1, 1)),
        ([P(-sx, -sy, -sz), P(sx, -sy, -sz), P(sx, -sy, sz), P(-sx, -sy, sz)], (0, 0, 1, 1)),
    ]
    u0, v0, u1, v1 = uv_rect
    for corners, _ in spec:
        panel2(mesh, corners, region, weights, uv_rect=(u0, v0, u1, v1))


def disc2(mesh, center, radius, region, weights, seg=18, axis='z', glass=False, uv_center=(0.5, 0.5),
          uv_rect=(0.0, 0.0, 1.0, 1.0), ry=None):
    """Disc or ellipse facing `axis`.  ry lets the disc be taller / flatter."""
    cx, cy, cz = center
    rx = radius
    ryy = radius if ry is None else ry
    u0, v0, u1, v1 = uv_rect
    ids = []
    for i in range(seg):
        a = (i / seg) * np.pi * 2.0
        px, py = np.cos(a), np.sin(a)
        if axis == 'z':
            p = (cx + px * rx, cy + py * ryy, cz)
        elif axis == 'y':
            p = (cx + px * rx, cy, cz + py * ryy)
        else:
            p = (cx, cy + px * rx, cz + py * ryy)
        ids.append(mesh.add_vert(p, uvp(region, u0 + (u1 - u0) * (0.5 + 0.5 * px),
                                       v0 + (v1 - v0) * (0.5 + 0.5 * py)), weights))
    c = mesh.add_vert(center, uvp(region, u0 + (u1 - u0) * uv_center[0], v0 + (v1 - v0) * uv_center[1]), weights)
    for i in range(seg):
        k = (i + 1) % seg
        if axis == 'z':
            # +Z-facing winding (counter-clockwise seen from +Z)
            mesh.add_face(c, ids[k], ids[i], glass)
        else:
            mesh.add_face(c, ids[i], ids[k], glass)
    return ids


def oval_ring(mesh, center, rx, ry, tube_r, region, weights, seg=24, tube_seg=6, axis='z', uv_scale=1.0):
    cx, cy, cz = center
    pts = []
    for i in range(seg):
        a = (i / seg) * np.pi * 2.0
        if axis == 'z':
            pts.append((cx + rx * np.cos(a), cy + ry * np.sin(a), cz))
        elif axis == 'y':
            pts.append((cx + rx * np.cos(a), cy, cz + ry * np.sin(a)))
        else:
            pts.append((cx, cy + rx * np.cos(a), cz + ry * np.sin(a)))
    outward = [np.array(p) - np.array(center) for p in pts]
    return tube2(mesh, pts, tube_r, region, weights, seg=tube_seg, closed=True, cap=False, outward=outward)


def loft_z2(mesh, sections, seg, region, round_exp=0.62, cap_start=True, cap_end=True,
            uv_fn=None, uv_rect=(0.0, 0.0, 1.0, 1.0)):
    """Loft along Z (heel -> toe); sections carry z, cx, cy, rx, ry, w."""
    u0, v0, u1, v1 = uv_rect
    idx = []
    for j, s in enumerate(sections):
        ids = []
        for i in range(seg):
            a = (i / seg) * np.pi * 2.0
            ca, sa = np.cos(a), np.sin(a)
            x = s.get('cx', 0.0) + np.sign(ca) * abs(ca) ** round_exp * s['rx']
            y = s.get('cy', 0.0) + np.sign(sa) * abs(sa) ** round_exp * s['ry']
            if uv_fn is not None:
                tuv = uv_fn(i / seg, j / max(1, len(sections) - 1), s)
            else:
                tuv = uvp(region, u0 + (u1 - u0) * (i / seg), v0 + (v1 - v0) * (j / max(1, len(sections) - 1)))
            ids.append(mesh.add_vert((x, y, s['z']), tuv, s['w']))
        idx.append(ids)
    for j in range(len(idx) - 1):
        lo, hi = idx[j], idx[j + 1]
        for i in range(seg):
            k = (i + 1) % seg
            mesh.add_quad(lo[i], lo[k], hi[k], hi[i])
    if cap_start:
        s = sections[0]
        c = mesh.add_vert((s.get('cx', 0.0), s.get('cy', 0.0), s['z']),
                          uv_fn(0.5, 0.0, s) if uv_fn else uvp(region, (u0 + u1) / 2, v0), s['w'])
        for i in range(seg):
            k = (i + 1) % seg
            mesh.add_face(c, idx[0][k], idx[0][i])
    if cap_end:
        s = sections[-1]
        c = mesh.add_vert((s.get('cx', 0.0), s.get('cy', 0.0), s['z']),
                          uv_fn(0.5, 1.0, s) if uv_fn else uvp(region, (u0 + u1) / 2, v1), s['w'])
        for i in range(seg):
            k = (i + 1) % seg
            mesh.add_face(c, idx[-1][i], idx[-1][k])
    return idx


# ------------------------------------------------------------------ weights
def w_neck(y):
    return w_neck_y(y)


def w_arm_all(y, x, z, side):
    """Continuous shoulder -> upper arm -> forearm blend around arm/torso seam."""
    au = ARM_UL if side > 0 else ARM_UR
    al = ARM_LL if side > 0 else ARM_LR
    kb = smooth(0.20, 0.06, y)          # elbow share (0 above elbow, 1 below)
    ay = smooth(0.29, 0.39, y)          # 0 below armpit, 1 at shoulder
    ax = smooth(0.105, 0.235, abs(x))   # inner chest stays on torso
    a = (1.0 - ay) + ay * (0.18 + 0.82 * ax)
    a = clamp(a, 0.0, 1.0)
    return blend((TORSO, 1.0 - a), (au, a * (1.0 - kb)), (al, a * kb))


def w_torso_shoulders(y, x, z):
    """Cloth body weights: pelvis below the waist, torso above, shoulder sides
    share some upper-arm influence so lifted arms carry the garment shoulder."""
    base = dict(w_torso_y(y))
    torso_share = base.get(TORSO, 0.0)
    sh_arm = smooth(0.30, 0.44, y) * smooth(0.115, 0.225, abs(x)) * 0.58
    if torso_share <= 1e-5 or sh_arm <= 1e-5:
        return [(b, w) for b, w in base.items()]
    bone = ARM_UL if x >= 0 else ARM_UR
    pairs = [(b, w * (1.0 - sh_arm)) for b, w in base.items()]
    pairs.append((bone, torso_share * sh_arm))
    return blend(*pairs)


def w_skirt(y):
    p_th = smooth(0.05, -0.35, y) * 0.34
    return blend((PELVIS, (1 - p_th) * 0.70), (TORSO, (1 - p_th) * 0.30),
                 (THIGH_L, p_th * 0.5), (THIGH_R, p_th * 0.5))


def arm_cx(side, y):
    """Arm centreline x for the hanging rest arm."""
    if y >= 0.13:
        t = clamp((0.435 - y) / (0.435 - 0.13))
        return side * (0.184 + (0.250 - 0.184) * t)
    return side * 0.250


# ------------------------------------------------------------------ human parts
def add_neck_human(mesh, scale=1.0, top=0.615, region='skin', rx_scale=1.0):
    rings = [
        {'y': 0.375, 'rx': 0.070 * scale * rx_scale, 'rz': 0.064 * scale, 'cz': -0.012, 'w': w_neck(0.375)},
        {'y': 0.430, 'rx': 0.061 * scale * rx_scale, 'rz': 0.057 * scale, 'cz': -0.010, 'w': w_neck(0.430)},
        {'y': 0.480, 'rx': 0.056 * scale * rx_scale, 'rz': 0.054 * scale, 'cz': -0.006, 'w': w_neck(0.480)},
        {'y': 0.530, 'rx': 0.057 * scale * rx_scale, 'rz': 0.056 * scale, 'cz': -0.002, 'w': w_neck(0.530)},
        {'y': 0.575, 'rx': 0.062 * scale * rx_scale, 'rz': 0.061 * scale, 'cz': 0.002, 'w': w_neck(0.575)},
        {'y': top, 'rx': 0.068 * scale * rx_scale, 'rz': 0.066 * scale, 'cz': 0.006, 'w': w_neck(top)},
    ]
    loft2(mesh, rings, 14, region, weights=None, cap_bottom=True, cap_top=False,
          uv_fn=lambda u, v, r, i: uv_skin(u, v))


def add_ear(mesh, side, y=0.642, z=0.004, scale=1.0, hx=1.0):
    """Shaped outer ear with a darker concha."""
    w = [(HEAD, 1.0)]
    cx = side * 0.098 * hx * scale
    ellipsoid2(mesh, (cx, y, z), (0.015 * scale, 0.032 * scale, 0.022 * scale), 'skin', w,
               lat_seg=8, lon_seg=12, uv_fn=uv_skin)
    # helix rim
    pts = []
    for i in range(10):
        a = -0.5 + i / 9.0 * 4.2
        pts.append((cx + side * 0.009, y + 0.026 * np.cos(a), z + 0.017 * np.sin(a)))
    tube2(mesh, pts, 0.0052 * scale, 'skin', w, seg=6, cap=True, outward=(side, 0, 0), uv_fn=_tuv('skin', 1, 0.5))
    # concha recess
    ellipsoid2(mesh, (cx + side * 0.012, y - 0.002, z + 0.002),
               (0.006 * scale, 0.015 * scale, 0.010 * scale), 'ear', w, lat_seg=6, lon_seg=10)


def add_bare_arm(mesh, side, region='skin', radius_scale=1.0, uv_fn=None, sleeve=False,
                 y_bottom=-0.135, cuff=True, cap_bottom=True, cap_top=True):
    """Shoulder-domed arm tube.  Inner shoulder shares torso weight so a raised
    arm stretches a continuous armpit instead of pulling out of the vest."""
    rings = []
    spec = [
        (-0.130, 0.041), (-0.105, 0.043), (-0.050, 0.046), (0.040, 0.050),
        (0.130, 0.054), (0.190, 0.058), (0.260, 0.062), (0.330, 0.066),
        (0.385, 0.067), (0.420, 0.064), (0.442, 0.052), (0.456, 0.028),
    ]
    if sleeve:
        spec = [(y, r + (0.014 if y > 0.20 else 0.012)) for y, r in spec]
    for y, r in spec:
        if y < y_bottom:
            continue
        cx = arm_cx(side, y)
        rings.append({'y': y, 'cx': cx, 'rx': r * radius_scale, 'rz': r * 1.04 * radius_scale})
    rings.sort(key=lambda r: r['y'])
    fn = uv_fn or (uv_skin if region == 'skin' else lambda u, v, r, i: uvp(region, u, v))
    fn4 = (lambda u, v, r, i: fn(u, v)) if uv_fn is None and region == 'skin' else fn
    loft2(mesh, rings, 14, region, weights=lambda yy, xx, zz, uu, vv, s=side: w_arm_all(yy, xx, zz, s),
          cap_bottom=cap_bottom, cap_top=cap_top, uv_fn=fn4, superellipse=0.95)
    # armpit gusset: fills the hollow between the lat and the upper arm
    for gx, gy, gz, rx, ry, rz in ((0.160, 0.372, 0.0, 0.036, 0.070, 0.055),):
        ellipsoid2(mesh, (side * gx, gy, gz), (rx, ry, rz), region, None,
                   lat_seg=8, lon_seg=12,
                   wfn=lambda p, s=side: w_arm_all(p[1], p[0], p[2], s),
                   uv_fn=(uv_skin if region == 'skin' else lambda u, v: uvp(region, u, v * 0.7)))


def add_hand(mesh, side, pose='relaxed', scale=1.0, region='skin', uv_fn=None, helpers=False, wrist=False):
    """Phase 05 continuous wrist-to-palm hand with buried, rounded fingers.

    `pose='grip'` closes the fingers around a vertical rapier grip with the
    thumb crossing over it.  `wrist` is kept for call compatibility; the wrist
    blend is now always recorded for rigs that carry wrist helpers.
    """
    from hero_phase5 import add_ps2_hand
    add_ps2_hand(mesh, side, pose=pose, scale=scale, region=region, uvfn=(uv_fn or uv_skin),
                 helpers=True, top_y=-0.090, tags=bool(helpers or wrist))


def _add_hand_legacy(mesh, side, pose='relaxed', scale=1.0, region='skin', uv_fn=None, helpers=False, wrist=False):
    """Pre-Phase 05 hand kept for reference; add_hand above replaces it."""
    bone = ARM_LL if side > 0 else ARM_LR
    w = [(bone, 1.0)]
    suffix = 'L' if side > 0 else 'R'
    v_start = len(mesh.pos)
    fn = uv_fn or uv_skin
    fn4 = lambda u, v, r, i: fn(u, v)
    cx = side * 0.247

    # wrist cuff stump emerging from the sleeve
    wrist = [
        {'y': -0.155, 'cx': cx, 'rx': 0.0265 * scale, 'rz': 0.0305 * scale, 'w': w},
        {'y': -0.130, 'cx': cx, 'rx': 0.0270 * scale, 'rz': 0.0320 * scale, 'w': w},
        {'y': -0.108, 'cx': cx, 'rx': 0.0280 * scale, 'rz': 0.0340 * scale, 'w': w},
    ]
    loft2(mesh, wrist, 12, region, weights=None, cap_bottom=True, cap_top=True, uv_fn=fn4, superellipse=0.9)
    if pose == 'grip':
        palm = [
            {'y': -0.258, 'cx': cx, 'rx': 0.0235 * scale, 'rz': 0.041 * scale, 'w': w},
            {'y': -0.238, 'cx': cx, 'rx': 0.0250 * scale, 'rz': 0.044 * scale, 'w': w},
            {'y': -0.208, 'cx': cx, 'rx': 0.0260 * scale, 'rz': 0.040 * scale, 'w': w},
            {'y': -0.180, 'cx': cx, 'rx': 0.0260 * scale, 'rz': 0.036 * scale, 'w': w},
            {'y': -0.155, 'cx': cx, 'rx': 0.0250 * scale, 'rz': 0.032 * scale, 'w': w},
        ]
        loft2(mesh, palm, 12, region, weights=None, cap_bottom=True, cap_top=True, uv_fn=fn4, superellipse=0.82)
        # four finger coils around the grip (stacked top to bottom)
        for i, yy in enumerate((-0.200, -0.219, -0.238, -0.256)):
            s = 1.0 - (0.020 * i)
            base_y = yy
            pts = [
                (side * 0.242, base_y, 0.034),
                (side * 0.268, base_y, 0.044),
                (side * 0.280, base_y, 0.060),
                (side * 0.270, base_y, 0.074),
                (side * 0.248, base_y, 0.069),
            ]
            tube2(mesh, pts, [0.0110, 0.0112, 0.0108, 0.0100, 0.0082], region, w, seg=7,
                  cap=True, outward=(0, 0, 1), uv_fn=lambda t, a, s=s: fn(a, 0.18 + 0.35 * t))
        # opposed thumb crossing the top of the grip
        thumb = [
            (side * 0.234, -0.188, 0.034),
            (side * 0.246, -0.180, 0.058),
            (side * 0.268, -0.184, 0.074),
            (side * 0.282, -0.198, 0.066),
        ]
        tube2(mesh, thumb, [0.0135, 0.0128, 0.0112, 0.0088], region, w, seg=8,
              cap=True, outward=(0, 1, 0), uv_fn=lambda t, a: fn(a, 0.10 + 0.30 * t))
        if wrist:
            mesh.tag(v_start, len(mesh.pos), 'wrist' + suffix)
        return

    # relaxed hand
    palm = [
        {'y': -0.240, 'cx': cx, 'rx': 0.0190 * scale, 'rz': 0.0380 * scale, 'w': w},
        {'y': -0.224, 'cx': cx, 'rx': 0.0220 * scale, 'rz': 0.0430 * scale, 'w': w},
        {'y': -0.202, 'cx': cx, 'rx': 0.0238 * scale, 'rz': 0.0442 * scale, 'w': w},
        {'y': -0.180, 'cx': cx, 'rx': 0.0248 * scale, 'rz': 0.0400 * scale, 'w': w},
        {'y': -0.158, 'cx': cx, 'rx': 0.0250 * scale, 'rz': 0.0335 * scale, 'w': w},
        {'y': -0.142, 'cx': cx, 'rx': 0.0240 * scale, 'rz': 0.0300 * scale, 'w': w},
    ]
    loft2(mesh, palm, 12, region, weights=None, cap_bottom=True, cap_top=True, uv_fn=fn4, superellipse=0.82)
    # knuckle pad line
    ellipsoid2(mesh, (cx + side * 0.004, -0.226, 0.006), (0.013 * scale, 0.020 * scale, 0.036 * scale),
               region, w, lat_seg=5, lon_seg=10, uv_fn=lambda u, v: fn(u, 0.5 + 0.3 * v))
    fingers = [
        (0.036, 0.090, 0.0098),   # index
        (0.017, 0.102, 0.0102),   # middle
        (-0.003, 0.096, 0.0097),  # ring
        (-0.022, 0.078, 0.0087),  # little
    ]
    finger_names = ('index', 'middle', 'ring', 'little')
    for z0, length, rad in fingers:
        pts, rads = [], []
        for k in range(5):
            t = k / 4.0
            pts.append((side * (0.247 - 0.004 * t - 0.019 * t * t),
                        -0.226 - length * scale * t,
                        z0 + 0.013 * t * t))
            r = rad * scale * (0.88 + 0.22 * np.sin(np.pi * min(1.0, t * 1.25)) - 0.22 * t * t)
            rads.append(max(0.0054, r))
        v0 = len(mesh.pos)
        tube2(mesh, pts, rads, region, w, seg=7, cap=True, outward=(0, 0, 1),
              uv_fn=lambda t, a: fn(a, 0.28 + 0.40 * t))
        if helpers:
            mesh.tag(v0, len(mesh.pos), finger_names[fingers.index((z0, length, rad))] + suffix)
    thumb = [
        (side * 0.229, -0.176, 0.029),
        (side * 0.214, -0.196, 0.045),
        (side * 0.204, -0.220, 0.054),
        (side * 0.200, -0.242, 0.056),
    ]
    v0 = len(mesh.pos)
    tube2(mesh, thumb, [0.0130 * scale, 0.0122 * scale, 0.0108 * scale, 0.0088 * scale], region, w,
          seg=8, cap=True, outward=(0, 0, 1), uv_fn=lambda t, a: fn(a, 0.12 + 0.34 * t))
    if helpers:
        mesh.tag(v0, len(mesh.pos), 'thumb' + suffix)
    if wrist:
        mesh.tag(v_start, len(mesh.pos), 'wrist' + suffix)


def add_cuff(mesh, side, top_y=-0.100, bottom_y=-0.152, radius=0.049, region='rib', turnback=False):
    """Thick folded sleeve cuff."""
    bone = ARM_LL if side > 0 else ARM_LR
    w = [(bone, 1.0)]
    rings = [
        {'y': bottom_y - 0.006, 'cx': side * 0.250, 'rx': radius * 0.90, 'rz': radius * 0.92, 'w': w},
        {'y': bottom_y, 'cx': side * 0.250, 'rx': radius * 1.05, 'rz': radius * 1.07, 'w': w},
        {'y': (top_y + bottom_y) * 0.5, 'cx': side * 0.250, 'rx': radius * 1.12, 'rz': radius * 1.14, 'w': w},
        {'y': top_y, 'cx': side * 0.250, 'rx': radius * 1.06, 'rz': radius * 1.08, 'w': w},
        {'y': top_y + 0.010, 'cx': side * 0.250, 'rx': radius * 0.94, 'rz': radius * 0.96, 'w': w},
    ]
    loft2(mesh, rings, 14, region, weights=None, cap_bottom=True, cap_top=True, uv_fn=None,
          superellipse=0.95)


def add_boot(mesh, side, style='combat', region='shoe', cuff_region='leather', sole_region='sole',
             shaft_top=-0.520, toe_region=None):
    """Structured boot/shoe: separate heel block, arch sole, toe spring, upper
    with toe box and heel counter, padded collar, folded cuff, straps + buckles,
    laces/tongue."""
    sh = SHIN_L if side > 0 else SHIN_R
    th = THIGH_L if side > 0 else THIGH_R
    w = [(sh, 1.0)]
    cx = side * 0.110
    toe_region = toe_region or region
    is_sneaker = style == 'sneaker'

    # --- sole: heel block, shank, forefoot, slightly rolled toe
    sole_sections = []
    if is_sneaker:
        zs = [(-0.105, 0.052, 0.019, -0.931), (-0.060, 0.067, 0.020, -0.929), (-0.010, 0.070, 0.017, -0.932),
              (0.035, 0.060, 0.015, -0.935), (0.080, 0.072, 0.018, -0.931), (0.135, 0.074, 0.018, -0.931),
              (0.185, 0.064, 0.018, -0.930), (0.214, 0.040, 0.014, -0.927)]
    else:
        zs = [(-0.108, 0.056, 0.024, -0.924), (-0.070, 0.070, 0.024, -0.924), (-0.030, 0.070, 0.022, -0.925),
              (-0.012, 0.058, 0.016, -0.934), (0.030, 0.056, 0.015, -0.939), (0.075, 0.072, 0.020, -0.934),
              (0.135, 0.074, 0.020, -0.934), (0.185, 0.066, 0.020, -0.932), (0.214, 0.042, 0.016, -0.924)]
    for z, rx, ry, cy in zs:
        sole_sections.append({'z': z, 'cx': cx, 'cy': cy, 'rx': rx, 'ry': ry, 'w': w})
    loft_z2(mesh, sole_sections, 16, sole_region, round_exp=0.58, uv_rect=(0.0, 0.0, 1.0, 1.0))

    # --- upper foot: heel cup to toe box
    upper_sections = []
    for z, rx, ry, cy in (
        (-0.100, 0.050, 0.042, -0.902), (-0.072, 0.062, 0.052, -0.896),
        (-0.035, 0.067, 0.057, -0.891), (0.010, 0.068, 0.056, -0.892),
        (0.060, 0.067, 0.052, -0.896), (0.110, 0.068, 0.050, -0.900),
        (0.155, 0.064, 0.044, -0.905), (0.192, 0.050, 0.034, -0.911),
        (0.212, 0.032, 0.021, -0.916),
    ):
        upper_sections.append({'z': z, 'cx': cx, 'cy': cy, 'rx': rx, 'ry': ry, 'w': w})
    loft_z2(mesh, upper_sections, 16, region, round_exp=0.62, uv_rect=(0.0, 0.05, 1.0, 0.90))

    # --- toe cap overlay
    toe = []
    for z, rx, ry, cy in ((0.145, 0.062, 0.040, -0.909), (0.178, 0.054, 0.034, -0.912),
                          (0.203, 0.042, 0.027, -0.914), (0.216, 0.028, 0.017, -0.918)):
        toe.append({'z': z, 'cx': cx, 'cy': cy, 'rx': rx, 'ry': ry, 'w': w})
    loft_z2(mesh, toe, 14, toe_region, round_exp=0.62, uv_rect=(0.02, 0.25, 0.98, 0.95))
    # stitched toe seam
    toe_seam = [(cx - 0.058, -0.893, 0.140), (cx, -0.866, 0.160), (cx + 0.058, -0.893, 0.140)]
    tube2(mesh, toe_seam, 0.0030, 'ear' if False else 'sole', w, seg=5, cap=True, outward=(0, 1, 0))

    # heel counter thickness
    ellipsoid2(mesh, (cx, -0.913, -0.092), (0.054, 0.048, 0.028), cuff_region, w,
               lat_seg=6, lon_seg=12, uv_rect=(0.0, 0.55, 1.0, 0.95))
    # heel pull tab
    panel2(mesh, [(cx - 0.018, -0.862, -0.102), (cx + 0.018, -0.862, -0.102),
                  (cx + 0.016, -0.905, -0.104), (cx - 0.016, -0.905, -0.104)],
           cuff_region, w, double=True)

    if is_sneaker:
        # padded ankle collar, tongue, four lace crossings, side flash
        for y, r, rr in ((-0.852, 0.062, 0.062), (-0.836, 0.064, 0.064), (-0.816, 0.060, 0.060)):
            loft2(mesh, [{'y': y - 0.010, 'cx': cx, 'rx': r, 'rz': rr, 'w': w},
                         {'y': y + 0.010, 'cx': cx, 'rx': r + 0.003, 'rz': rr + 0.003, 'w': w}],
                  14, 'rib', weights=None, cap_bottom=False, cap_top=False)
        # tongue leaning forward from the ankle (dark knit so it reads inset)
        panel2(mesh, [(cx - 0.035, -0.852, 0.028), (cx + 0.035, -0.852, 0.028),
                      (cx + 0.029, -0.890, 0.096), (cx - 0.029, -0.890, 0.096)],
               'rib', w, double=True, uv_rect=(0.1, 0.1, 0.9, 0.6))
        for i in range(4):
            y = -0.844 - i * 0.011
            z = 0.045 + i * 0.014
            pts = [(cx - 0.048, y - 0.008, z), (cx, y + 0.004, z + 0.009), (cx + 0.048, y - 0.008, z)]
            tube2(mesh, pts, 0.0038, 'tank', w, seg=5, cap=True, outward=(0, 1, 0), v_rect=(0.15, 0.45))
        # lace eyelet bars
        for sx in (-1, 1):
            for i in range(4):
                y = -0.842 - i * 0.011
                z = 0.045 + i * 0.014
                ellipsoid2(mesh, (cx + sx * 0.050, y - 0.002, z), (0.006, 0.006, 0.006), 'metal', w, lat_seg=4, lon_seg=6)
        # rubber toe bumper sidewall strip
        for sx in (-1, 1):
            pts = [(cx + sx * 0.066, -0.912, 0.030), (cx + sx * 0.070, -0.916, 0.100),
                   (cx + sx * 0.060, -0.914, 0.168), (cx + sx * 0.036, -0.916, 0.208)]
            tube2(mesh, pts, 0.0062, sole_region, w, seg=6, cap=True, outward=(sx, 0, 0), v_rect=(0.2, 0.8))
        # heel tab
        box2(mesh, (cx, -0.848, -0.095), (0.038, 0.034, 0.010), 'rib', w)
        return

    # --- tall boot shaft from the foot to below the knee
    shaft = []
    for y, r in ((shaft_top - 0.010, 0.081), (shaft_top + 0.030, 0.084), (-0.600, 0.086),
                 (-0.690, 0.083), (-0.770, 0.078), (-0.840, 0.072), (-0.878, 0.066), (-0.892, 0.060)):
        if y < shaft_top - 0.011:
            continue
        shaft.append({'y': y, 'cx': side * (0.108 if y < -0.70 else 0.110),
                      'rx': r, 'rz': r * 1.06, 'w': w_leg_y(y, side) if y > -0.66 else w})
    shaft.sort(key=lambda r: r['y'])
    loft2(mesh, shaft, 16, region, weights=None, cap_bottom=True, cap_top=True, superellipse=0.95,
          uv_fn=lambda u, v, r, i: uvp(region, u, 0.15 + 0.75 * v))
    # turned-down cuff (thick, sits at the top of the shaft)
    cuff_rings = [
        {'y': shaft_top - 0.004, 'cx': side * 0.108, 'rx': 0.083, 'rz': 0.088, 'w': w_leg_y(shaft_top, side)},
        {'y': shaft_top + 0.012, 'cx': side * 0.108, 'rx': 0.093, 'rz': 0.098, 'w': w_leg_y(shaft_top, side)},
        {'y': shaft_top + 0.048, 'cx': side * 0.108, 'rx': 0.092, 'rz': 0.097, 'w': w_leg_y(shaft_top, side)},
        {'y': shaft_top + 0.056, 'cx': side * 0.108, 'rx': 0.082, 'rz': 0.087, 'w': w_leg_y(shaft_top, side)},
    ]
    loft2(mesh, cuff_rings, 16, cuff_region, weights=None, cap_bottom=True, cap_top=True, superellipse=0.92,
          uv_fn=lambda u, v, r, i: uvp(cuff_region, u, 0.50 + 0.42 * v))
    # straps + buckles
    for y, rx, rz in ((-0.790, 0.079, 0.084), (-0.680, 0.086, 0.092), (-0.575, 0.089, 0.095)):
        if y < shaft_top:
            continue
        loft2(mesh, [{'y': y - 0.014, 'cx': side * 0.108, 'rx': rx, 'rz': rz, 'w': w},
                     {'y': y + 0.014, 'cx': side * 0.108, 'rx': rx, 'rz': rz, 'w': w}],
              16, 'leather2', weights=None, cap_bottom=False, cap_top=False, superellipse=0.95)
        box2(mesh, (side * (0.108 + rx * 0.86), y, 0.026), (0.012, 0.034, 0.024), 'gold' if style == 'captain' else 'metal', w)
    # laces / front strap detail
    for i in range(3):
        y = -0.846 + i * 0.024
        z = 0.058 + i * 0.008
        pts = [(cx - 0.040, y, z), (cx, y + 0.004, z + 0.010), (cx + 0.040, y, z)]
        tube2(mesh, pts, 0.0032, 'leather2' if style in ('combat', 'captain') else 'tank',
              w, seg=5, cap=True, outward=(0, 0, 1))
    # boot top seam band
    oval_ring(mesh, (side * 0.108, shaft_top + 0.004, 0.0), 0.088, 0.093, 0.006, cuff_region,
              w_leg_y(shaft_top, side), seg=20, tube_seg=6, axis='y')


def add_hair_cap(mesh, hx=1.0, hz=1.0, low=0.655, top=0.835, opening=1.08, scale=1.0,
                 bulge=1.0, region='hair', uv_fn=None, seg=33):
    """Snug sculpted hair cap with a shaped front hairline."""
    hx2 = hx * scale
    hz2 = hz * scale
    w = [(HEAD, 1.0)]
    fn = uv_fn or (lambda u, v: uvp(region, u, v))
    specs = [
        (low - 0.010, 0.090, 0.094, opening * 1.28, 'half'),
        (low + 0.016, 0.102, 0.106, opening * 1.10, 'half'),
        (low + 0.050, 0.111, 0.115, opening * 0.74, 'half'),
        (low + 0.082, 0.116 * bulge, 0.120 * bulge, opening * 0.34, 'half'),
        (low + 0.112, 0.114 * bulge, 0.118 * bulge, 0.0, 'full'),
        (top - 0.040, 0.102 * bulge, 0.106 * bulge, 0.0, 'full'),
        (top - 0.012, 0.074 * bulge, 0.080 * bulge, 0.0, 'full'),
        (top + 0.005, 0.030 * bulge, 0.036 * bulge, 0.0, 'full'),
    ]
    idx = []
    for j, (y, rx, rz, a0, kind) in enumerate(specs):
        ids = []
        a1 = 2 * np.pi - a0 if kind == 'half' else 2 * np.pi
        for i in range(seg):
            u = i / (seg - 1)
            a = a0 + (a1 - a0) * u
            x = rx * hx2 * np.sin(a)
            z = (-0.010 + rz * np.cos(a)) * hz2
            ids.append(mesh.add_vert((x, y, z), fn(u * 0.98, j / (len(specs) - 1)), w))
        idx.append(ids)
    for j in range(len(idx) - 1):
        lo, hi = idx[j], idx[j + 1]
        for i in range(seg - 1):
            mesh.add_quad(lo[i], lo[i + 1], hi[i + 1], hi[i])


def add_back_seam(mesh, pts, region, weights, radius=0.0035):
    return tube2(mesh, pts, radius, region, weights, seg=5, cap=True, outward=(0, 0, -1))
