"""Custom clothing, hair, faces and accessories for the Phase 2 prototypes.

All geometry is built in OUCH rest space and weighted to the 11 physics bones.
UVs point into the painted atlas from hero_v2_atlas.py.
"""
import numpy as np

from hero_mesh import (
    Mesh, PELVIS, TORSO, HEAD, ARM_UL, ARM_LL, ARM_UR, ARM_LR,
    THIGH_L, SHIN_L, THIGH_R, SHIN_R, blend, tube_path, ellipsoid,
)
from hero_v2_atlas import (
    uv, uv_body, uv_brow, uv_eye, uv_stubble, uv_frame, REGIONS,
)


def clamp(x, a=0.0, b=1.0):
    return max(a, min(b, x))


def smooth(a, b, x):
    t = clamp((x - a) / (b - a)) if b != a else (1.0 if x >= b else 0.0)
    return t * t * (3.0 - 2.0 * t)


# ------------------------------------------------------------------ weights
def w_torso_y(y):
    p = smooth(0.06, -0.10, y)
    return blend((PELVIS, p), (TORSO, 1.0 - p))


def w_leg_y(y, side):
    th = THIGH_L if side > 0 else THIGH_R
    sh = SHIN_L if side > 0 else SHIN_R
    # hip blend
    p = smooth(-0.02, -0.16, y)  # 0 at hip, 1 below
    hip_pelvis = (1.0 - p) * 0.55
    # knee blend
    k = smooth(-0.38, -0.58, y)  # 0 above knee, 1 below
    return blend((PELVIS, hip_pelvis), (th, (1.0 - hip_pelvis) * (1.0 - k)), (sh, (1.0 - hip_pelvis) * k))


def w_arm_y(y, side):
    au = ARM_UL if side > 0 else ARM_UR
    al = ARM_LL if side > 0 else ARM_LR
    # shoulder blend: torso at top, arm below
    t = smooth(0.47, 0.34, y)  # 0 at shoulder top, 1 below
    torso = (1.0 - t) * 0.55
    # elbow blend
    k = smooth(0.20, 0.06, y)
    return blend((TORSO, torso), (au, (1.0 - torso) * (1.0 - k)), (al, (1.0 - torso) * k))


def w_shoulder(p, side, arm_min=0.35, arm_max=0.85):
    ax = abs(p[0])
    arm = arm_min + (arm_max - arm_min) * smooth(0.11, 0.25, ax)
    bone = ARM_UL if side > 0 else ARM_UR
    return blend((TORSO, 1.0 - arm), (bone, arm))


def w_neck_y(y):
    h = smooth(0.44, 0.54, y)
    return blend((TORSO, 1.0 - h), (HEAD, h))


# ------------------------------------------------------------------ primitives
def loft(mesh, rings, seg, region, weights=None, arc=None, cap_bottom=False, cap_top=False,
         superellipse=1.0, uv_fn=None, u_scale=1.0, v_scale=1.0, phase=0.0):
    """Loft rings bottom -> top.  Ring: y, cx, cz, rx, rz, optional w, a0, a1, v."""
    closed = arc is None
    idx = []
    n = len(rings)
    for j, ring in enumerate(rings):
        if arc == 'ring':
            a0 = ring.get('a0', 0.0)
            a1 = ring.get('a1', np.pi * 2.0)
            closed_ring = False
        elif arc is None:
            a0, a1 = 0.0, np.pi * 2.0
            closed_ring = True
        else:
            a0, a1 = arc
            closed_ring = False
        count = seg if closed_ring else seg + 1
        v = ring.get('v', j / max(1, n - 1))
        ids = []
        for i in range(count):
            u = i / seg
            a = a0 + (a1 - a0) * u + phase
            sa, ca = np.sin(a), np.cos(a)
            if superellipse != 1.0:
                sa = np.sign(sa) * abs(sa) ** superellipse
                ca = np.sign(ca) * abs(ca) ** superellipse
            x = ring.get('cx', 0.0) + ring['rx'] * sa
            z = ring.get('cz', 0.0) + ring['rz'] * ca
            y = ring['y']
            w = ring.get('w')
            if w is None:
                w = weights(y, x, z, u, v) if callable(weights) else weights
            if uv_fn is not None:
                tuv = uv_fn(u, v, ring, i)
            else:
                tuv = uv(region, u * u_scale, v * v_scale)
            ids.append(mesh.add_vert((x, y, z), tuv, w))
        idx.append(ids)
    for j in range(n - 1):
        lo, hi = idx[j], idx[j + 1]
        ring = rings[j]
        closed_ring = closed if arc != 'ring' else False
        cnt = seg if closed_ring else seg
        for i in range(cnt):
            k = (i + 1) % seg if closed_ring else i + 1
            mesh.add_quad(lo[i], lo[k], hi[k], hi[i])
    if cap_bottom and closed:
        r = rings[0]
        w = r.get('w') or (weights(r['y'], r.get('cx', 0.0), r.get('cz', 0.0), 0.5, 0.0) if callable(weights) else weights)
        c = mesh.add_vert((r.get('cx', 0.0), r['y'], r.get('cz', 0.0)),
                          uv_fn(0.5, 0.0, r, 0) if uv_fn else uv(region, 0.5, 0.0), w)
        for i in range(seg):
            k = (i + 1) % seg
            mesh.add_face(c, idx[0][k], idx[0][i])
    if cap_top and closed:
        r = rings[-1]
        w = r.get('w') or (weights(r['y'], r.get('cx', 0.0), r.get('cz', 0.0), 0.5, 1.0) if callable(weights) else weights)
        c = mesh.add_vert((r.get('cx', 0.0), r['y'], r.get('cz', 0.0)),
                          uv_fn(0.5, 1.0, r, 0) if uv_fn else uv(region, 0.5, 1.0), w)
        for i in range(seg):
            k = (i + 1) % seg
            mesh.add_face(c, idx[-1][i], idx[-1][k])
    return idx


def ellipsoid_custom(mesh, center, radii, region, weights, lat_seg=8, lon_seg=12,
                     lat_range=(-np.pi / 2, np.pi / 2), lon_range=(0.0, np.pi * 2),
                     wfn=None, uv_fn=None, glass=False):
    cx, cy, cz = center
    rx, ry, rz = radii
    closed_lon = abs((lon_range[1] - lon_range[0]) - np.pi * 2) < 1e-6
    count = lon_seg if closed_lon else lon_seg + 1
    rings = []
    for j in range(lat_seg + 1):
        lat = lat_range[0] + (lat_range[1] - lat_range[0]) * (j / lat_seg)
        cl = np.cos(lat)
        y = cy + np.sin(lat) * ry
        ids = []
        for i in range(count):
            u = i / lon_seg
            lon = lon_range[0] + (lon_range[1] - lon_range[0]) * u
            x = cx + rx * cl * np.sin(lon)
            z = cz + rz * cl * np.cos(lon)
            w = wfn((x, y, z)) if wfn else weights
            tuv = uv_fn(u, j / lat_seg) if uv_fn else uv(region, u, j / lat_seg)
            ids.append(mesh.add_vert((x, y, z), tuv, w))
        rings.append(ids)
    for j in range(lat_seg):
        lo, hi = rings[j], rings[j + 1]
        for i in range(lon_seg):
            k = (i + 1) % lon_seg if closed_lon else i + 1
            if glass:
                mesh.add_face(lo[i], lo[k], hi[k], True)
                mesh.add_face(lo[i], hi[k], hi[i], True)
            else:
                mesh.add_quad(lo[i], lo[k], hi[k], hi[i])
    return rings


def tube(mesh, pts, radii, region, weights, seg=8, closed=False, cap=True, outward=None,
         uv_fn=None, glass=False, u_scale=1.0, v_scale=1.0):
    pts = [np.array(p, dtype=float) for p in pts]
    n = len(pts)
    if uv_fn is None:
        def uvf(t, a):
            return uv(region, a * u_scale, t * v_scale)
    else:
        uvf = uv_fn
    if callable(weights):
        ws = [weights(i, n, pts[i]) for i in range(n)]
    elif isinstance(weights, list) and weights and isinstance(weights[0], (list, tuple)) and not isinstance(weights[0], int):
        # Constant weight list [(bone, w), ...] or per-point list of such lists.
        if isinstance(weights[0][0], (int, np.integer)):
            ws = [weights] * n
        else:
            ws = weights
    else:
        ws = [weights] * n
    return tube_path(mesh, pts, radii, radii, seg, uvf, ws, outward=outward,
                     closed=closed, cap_start=cap, cap_end=cap, glass=glass)


def panel(mesh, corners, region, weights, uv_rect=(0.0, 0.0, 1.0, 1.0), double=False):
    x0, y0, x1, y1 = uv_rect
    uvs = [(x0, y1), (x1, y1), (x1, y0), (x0, y0)]
    ids = []
    for p, (u, v) in zip(corners, uvs):
        ids.append(mesh.add_vert(p, uv(region, u, v), weights))
    mesh.add_quad(ids[0], ids[1], ids[2], ids[3])
    if double:
        mesh.add_quad(ids[3], ids[2], ids[1], ids[0])
    return ids


def box(mesh, center, size, region, weights, uv_rect=(0.0, 0.0, 1.0, 1.0), rot_y=0.0):
    cx, cy, cz = center
    sx, sy, sz = size[0] / 2, size[1] / 2, size[2] / 2
    c, s = np.cos(rot_y), np.sin(rot_y)
    def P(x, y, z):
        return (cx + x * c + z * s, cy + y, cz - x * s + z * c)
    faces = [
        ([P(-sx, -sy, sz), P(sx, -sy, sz), P(sx, sy, sz), P(-sx, sy, sz)], (0, 0, 1, 1)),
        ([P(sx, -sy, -sz), P(-sx, -sy, -sz), P(-sx, sy, -sz), P(sx, sy, -sz)], (0, 0, 1, 1)),
        ([P(sx, -sy, sz), P(sx, -sy, -sz), P(sx, sy, -sz), P(sx, sy, sz)], (0, 0, 1, 1)),
        ([P(-sx, -sy, -sz), P(-sx, -sy, sz), P(-sx, sy, sz), P(-sx, sy, -sz)], (0, 0, 1, 1)),
        ([P(-sx, sy, sz), P(sx, sy, sz), P(sx, sy, -sz), P(-sx, sy, -sz)], (0, 0, 1, 1)),
        ([P(-sx, -sy, -sz), P(sx, -sy, -sz), P(sx, -sy, sz), P(-sx, -sy, sz)], (0, 0, 1, 1)),
    ]
    for corners, rect in faces:
        panel(mesh, corners, region, weights, rect)


def disc(mesh, center, radius, region, weights, seg=18, axis='z', glass=False, uv_center=(0.5, 0.5)):
    cx, cy, cz = center
    ids = []
    for i in range(seg):
        a = (i / seg) * np.pi * 2.0
        if axis == 'z':
            p = (cx + np.cos(a) * radius, cy + np.sin(a) * radius, cz)
        elif axis == 'y':
            p = (cx + np.cos(a) * radius, cy, cz + np.sin(a) * radius)
        else:
            p = (cx, cy + np.cos(a) * radius, cz + np.sin(a) * radius)
        ids.append(mesh.add_vert(p, uv(region, 0.5 + 0.5 * np.cos(a), 0.5 + 0.5 * np.sin(a)), weights))
    c = mesh.add_vert(center, uv(region, *uv_center), weights)
    for i in range(seg):
        k = (i + 1) % seg
        if glass:
            mesh.add_face(c, ids[i], ids[k], True)
        else:
            mesh.add_face(c, ids[i], ids[k])
    return ids


def ring_tube(mesh, center, radius, tube_r, region, weights, axis='z', seg=24, tube_seg=6):
    cx, cy, cz = center
    pts = []
    for i in range(seg):
        a = (i / seg) * np.pi * 2.0
        if axis == 'z':
            pts.append((cx + np.cos(a) * radius, cy + np.sin(a) * radius, cz))
        elif axis == 'y':
            pts.append((cx + np.cos(a) * radius, cy, cz + np.sin(a) * radius))
        else:
            pts.append((cx, cy + np.cos(a) * radius, cz + np.sin(a) * radius))
    outward = [np.array(p) - np.array(center) for p in pts]
    tube(mesh, pts, tube_r, region, weights, seg=tube_seg, closed=True, cap=False, outward=outward)


def spike(mesh, base, tip, radius, region, weights, seg=6, bend=None):
    base = np.array(base, dtype=float)
    tip = np.array(tip, dtype=float)
    mid = (base + tip) * 0.5
    if bend is not None:
        mid = mid + np.array(bend, dtype=float)
    pts = [base, base * 0.35 + mid * 0.65, mid, mid * 0.4 + tip * 0.6, tip]
    radii = [radius, radius * 0.95, radius * 0.72, radius * 0.40, 0.002]
    tube(mesh, pts, radii, region, weights, seg=seg, cap=True, outward=(0, 0, 1))


# ------------------------------------------------------------------ shared body parts
def add_neck(mesh, char):
    rings = [
        {'y': 0.395, 'rx': 0.062, 'rz': 0.058, 'cz': -0.006, 'w': w_neck_y(0.395)},
        {'y': 0.440, 'rx': 0.058, 'rz': 0.055, 'cz': -0.006, 'w': w_neck_y(0.440)},
        {'y': 0.480, 'rx': 0.054, 'rz': 0.052, 'cz': -0.004, 'w': w_neck_y(0.480)},
        {'y': 0.520, 'rx': 0.054, 'rz': 0.052, 'cz': -0.002, 'w': w_neck_y(0.520)},
        {'y': 0.600, 'rx': 0.064, 'rz': 0.060, 'cz': 0.000, 'w': w_neck_y(0.600)},
    ]
    # Use the lower part of the skin region so the stubble sub-rect stays free.
    def uvf(u, v, ring, i):
        return uv('skin', u, 0.30 + v * 0.70)
    loft(mesh, rings, 14, 'skin', weights=None, cap_bottom=True, cap_top=True, uv_fn=uvf)


def add_shoulder_caps(mesh, char):
    # Riot's bare shoulders: a rigid deltoid plug weighted 100% to the upper
    # arm.  It rotates with the arm and fills the arm/torso junction under the
    # leather shoulder pad.  No blended weights means it cannot stretch into a
    # sheet in the raised-arm pose.
    for side in (1, -1):
        arm = ARM_UL if side > 0 else ARM_UR
        ellipsoid_custom(mesh, (side * 0.188, 0.432, 0.0), (0.048, 0.046, 0.050), 'skin',
                         [(arm, 1.0)], lat_seg=10, lon_seg=14,
                         uv_fn=lambda u, v: uv('skin', u, 0.30 + 0.60 * v))


# ------------------------------------------------------------------ Noah
def add_noah_hoodie(mesh):
    # Torso shell with a natural shoulder slope and a slight waist taper.
    rings = [
        {'y': -0.135, 'rx': 0.182, 'rz': 0.122, 'w': w_torso_y(-0.135)},
        {'y': -0.085, 'rx': 0.190, 'rz': 0.126, 'w': w_torso_y(-0.085)},
        {'y': -0.040, 'rx': 0.184, 'rz': 0.122, 'w': w_torso_y(-0.040)},
        {'y': 0.020, 'rx': 0.172, 'rz': 0.116, 'w': w_torso_y(0.020)},
        {'y': 0.100, 'rx': 0.164, 'rz': 0.112, 'w': w_torso_y(0.100)},
        {'y': 0.190, 'rx': 0.170, 'rz': 0.116, 'w': w_torso_y(0.190)},
        {'y': 0.280, 'rx': 0.182, 'rz': 0.122, 'w': w_torso_y(0.280)},
        {'y': 0.355, 'rx': 0.194, 'rz': 0.128, 'w': w_torso_y(0.355)},
        {'y': 0.405, 'rx': 0.200, 'rz': 0.130, 'w': w_torso_y(0.405)},
        {'y': 0.435, 'rx': 0.198, 'rz': 0.126, 'w': w_torso_y(0.435)},
        {'y': 0.455, 'rx': 0.190, 'rz': 0.120, 'w': w_torso_y(0.455)},
        {'y': 0.470, 'rx': 0.170, 'rz': 0.110, 'w': w_torso_y(0.470)},
        {'y': 0.480, 'rx': 0.130, 'rz': 0.100, 'w': w_torso_y(0.480)},
        {'y': 0.486, 'rx': 0.085, 'rz': 0.090, 'w': w_torso_y(0.486)},
    ]
    loft(mesh, rings, 18, 'hoodie', weights=None, cap_bottom=True, cap_top=True, superellipse=0.86)

    # Ribbed hem.
    hem = [
        {'y': -0.150, 'rx': 0.180, 'rz': 0.120, 'w': w_torso_y(-0.150)},
        {'y': -0.125, 'rx': 0.188, 'rz': 0.126, 'w': w_torso_y(-0.125)},
        {'y': -0.098, 'rx': 0.186, 'rz': 0.124, 'w': w_torso_y(-0.098)},
    ]
    loft(mesh, hem, 18, 'rib', weights=None, cap_bottom=True, cap_top=False, superellipse=0.86)

    # Narrow tee panel in the open front.
    tee_rings = []
    for y, rx, rz in ((-0.100, 0.184, 0.122), (-0.010, 0.172, 0.117), (0.080, 0.162, 0.111),
                      (0.180, 0.166, 0.115), (0.280, 0.176, 0.121), (0.370, 0.188, 0.127),
                      (0.425, 0.190, 0.124), (0.450, 0.144, 0.110)):
        tee_rings.append({'y': y, 'rx': rx + 0.004, 'rz': rz + 0.004, 'w': w_torso_y(y)})
    loft(mesh, tee_rings, 6, 'tank', weights=None, arc=(-0.18, 0.18), superellipse=0.86)

    # Thin dark zipper edges and pull.
    for side in (1, -1):
        pts = []
        for y, rx, rz in ((-0.110, 0.186, 0.124), (-0.010, 0.174, 0.118), (0.090, 0.164, 0.112),
                          (0.190, 0.168, 0.116), (0.290, 0.178, 0.122), (0.380, 0.190, 0.128),
                          (0.438, 0.192, 0.124)):
            a = side * 0.18
            pts.append((rx * np.sin(a), y, rz * np.cos(a) + 0.004))
        tube(mesh, pts, 0.0042, 'frame', w_torso_y(0.2), seg=6, cap=True, outward=(0, 0, 1))
    box(mesh, (0.0, 0.400, 0.132), (0.012, 0.022, 0.008), 'metal', [(TORSO, 1.0)])

    # Hood behind the neck plus a rolled collar that hides the neck seam.
    hood_rings = [
        {'y': 0.400, 'rx': 0.100, 'rz': 0.110, 'cz': -0.052, 'w': [(TORSO, 1.0)], 'a0': 1.35, 'a1': 4.93},
        {'y': 0.450, 'rx': 0.106, 'rz': 0.124, 'cz': -0.062, 'w': [(TORSO, 1.0)], 'a0': 1.35, 'a1': 4.93},
        {'y': 0.495, 'rx': 0.096, 'rz': 0.114, 'cz': -0.058, 'w': [(TORSO, 1.0)], 'a0': 1.35, 'a1': 4.93},
        {'y': 0.525, 'rx': 0.072, 'rz': 0.092, 'cz': -0.048, 'w': [(TORSO, 1.0)], 'a0': 1.35, 'a1': 4.93},
    ]
    loft(mesh, hood_rings, 12, 'hoodie', weights=None, arc='ring')
    collar_pts = []
    for i in range(18):
        a = (i / 18) * np.pi * 2.0
        collar_pts.append((0.090 * np.sin(a), 0.482 + 0.010 * np.cos(a * 2), 0.004 + 0.080 * np.cos(a)))
    tube(mesh, collar_pts, 0.030, 'hoodie', [(TORSO, 1.0)], seg=8, closed=True, cap=False,
         outward=[np.array(p) - np.array([0, 0.482, 0.004]) for p in collar_pts])

    # Split kangaroo pocket panels on either side of the open zip.
    for side in (1, -1):
        pocket_rings = [
            {'y': -0.035, 'rx': 0.190, 'rz': 0.128, 'w': w_torso_y(-0.035)},
            {'y': 0.025, 'rx': 0.178, 'rz': 0.122, 'w': w_torso_y(0.025)},
            {'y': 0.080, 'rx': 0.166, 'rz': 0.116, 'w': w_torso_y(0.080)},
        ]
        arc = (0.20, 0.62) if side > 0 else (-0.62, -0.20)
        loft(mesh, pocket_rings, 6, 'hoodie', weights=None, arc=arc, superellipse=0.86)

    # Drawstrings.
    for side in (1, -1):
        pts = [(side * 0.022, 0.452, 0.126), (side * 0.025, 0.400, 0.132),
               (side * 0.023, 0.350, 0.130), (side * 0.026, 0.305, 0.126)]
        tube(mesh, pts, 0.0045, 'tank', [(TORSO, 1.0)], seg=6, cap=True, outward=(0, 0, 1))
        ellipsoid_custom(mesh, (side * 0.026, 0.299, 0.126), (0.005, 0.007, 0.005), 'metal',
                         [(TORSO, 1.0)], lat_seg=4, lon_seg=6)

    # Sleeves and rounded shoulder caps.
    for side in (1, -1):
        rings = []
        for y, cx, rx, rz in (
            (0.430, 0.172, 0.022, 0.022),
            (0.424, 0.180, 0.054, 0.054),
            (0.410, 0.188, 0.068, 0.068),
            (0.398, 0.196, 0.072, 0.072),
            (0.320, 0.214, 0.068, 0.068),
            (0.250, 0.232, 0.064, 0.064),
            (0.180, 0.244, 0.061, 0.061),
            (0.130, 0.250, 0.059, 0.059),
            (0.070, 0.250, 0.056, 0.056),
            (0.000, 0.250, 0.053, 0.053),
            (-0.070, 0.250, 0.050, 0.050),
            (-0.130, 0.250, 0.048, 0.048),
            (-0.155, 0.250, 0.046, 0.046),
        ):
            rings.append({'y': y, 'cx': side * cx, 'rx': rx, 'rz': rz, 'w': w_arm_y(y, side)})
        rings.reverse()
        loft(mesh, rings, 14, 'hoodie', weights=None, cap_bottom=True, cap_top=False)
        cuff = [
            {'y': -0.190, 'cx': side * 0.250, 'rx': 0.043, 'rz': 0.043, 'w': [(ARM_LL if side > 0 else ARM_LR, 1.0)]},
            {'y': -0.155, 'cx': side * 0.250, 'rx': 0.047, 'rz': 0.047, 'w': [(ARM_LL if side > 0 else ARM_LR, 1.0)]},
            {'y': -0.135, 'cx': side * 0.250, 'rx': 0.049, 'rz': 0.049, 'w': [(ARM_LL if side > 0 else ARM_LR, 1.0)]},
        ]
        loft(mesh, cuff, 14, 'rib', weights=None, cap_bottom=True, cap_top=False)


def add_noah_jeans(mesh):
    # Pelvis / hip shell, extended down to close the crotch.
    rings = [
        {'y': -0.170, 'rx': 0.146, 'rz': 0.100, 'w': [(PELVIS, 1.0)]},
        {'y': -0.130, 'rx': 0.154, 'rz': 0.104, 'w': [(PELVIS, 1.0)]},
        {'y': -0.080, 'rx': 0.158, 'rz': 0.106, 'w': [(PELVIS, 1.0)]},
        {'y': -0.030, 'rx': 0.156, 'rz': 0.104, 'w': [(PELVIS, 1.0)]},
        {'y': 0.025, 'rx': 0.152, 'rz': 0.100, 'w': w_torso_y(0.025)},
        {'y': 0.055, 'rx': 0.146, 'rz': 0.096, 'w': w_torso_y(0.055)},
    ]
    loft(mesh, rings, 18, 'denim', weights=None, cap_bottom=True, cap_top=True, superellipse=0.88)
    # Waistband.
    band = [
        {'y': 0.025, 'rx': 0.156, 'rz': 0.104, 'w': w_torso_y(0.025)},
        {'y': 0.060, 'rx': 0.150, 'rz': 0.098, 'w': w_torso_y(0.060)},
    ]
    loft(mesh, band, 18, 'denim', weights=None, cap_bottom=False, cap_top=False, superellipse=0.88)
    # Belt loops.
    for x in (-0.12, -0.045, 0.045, 0.12):
        z = 0.100 * np.sqrt(max(0.0, 1.0 - (x / 0.15) ** 2)) + 0.006
        box(mesh, (x, 0.040, z), (0.016, 0.052, 0.010), 'denim', [(PELVIS, 1.0)])
    # Fly seam strip.
    panel(mesh, [(-0.012, 0.020, 0.105), (0.012, 0.020, 0.105), (0.012, -0.095, 0.108), (-0.012, -0.095, 0.108)],
          'denim', [(PELVIS, 1.0)], uv_rect=(0.35, 0.0, 0.65, 0.45))
    # Back pockets.
    for side in (1, -1):
        cx = side * 0.078
        panel(mesh, [(cx - 0.045, 0.005, -0.102), (cx + 0.045, 0.005, -0.102),
                     (cx + 0.038, -0.075, -0.098), (cx - 0.038, -0.075, -0.098)],
              'denim', [(PELVIS, 1.0)], uv_rect=(0.1, 0.05, 0.9, 0.40))
        pts = [(cx - 0.042, 0.000, -0.104), (cx + 0.042, 0.000, -0.104)]
        tube(mesh, pts, 0.003, 'denim', [(PELVIS, 1.0)], seg=4, cap=True, outward=(0, 0, -1))

    # Legs with a fuller thigh, shaped knee and tapered calf.
    for side in (1, -1):
        rings = []
        for y, rx, rz in (
            (-0.045, 0.098, 0.104),
            (-0.120, 0.102, 0.108),
            (-0.220, 0.098, 0.104),
            (-0.320, 0.088, 0.094),
            (-0.420, 0.080, 0.086),
            (-0.480, 0.074, 0.080),
            (-0.540, 0.076, 0.082),
            (-0.640, 0.078, 0.084),
            (-0.740, 0.070, 0.076),
            (-0.820, 0.064, 0.068),
            (-0.860, 0.060, 0.064),
        ):
            rings.append({'y': y, 'cx': side * 0.11, 'rx': rx, 'rz': rz, 'w': w_leg_y(y, side)})
        rings.reverse()
        loft(mesh, rings, 14, 'denim', weights=None, cap_bottom=True, cap_top=True)
        # Rolled cuff.
        cuff = [
            {'y': -0.885, 'cx': side * 0.11, 'rx': 0.065, 'rz': 0.069, 'w': [(SHIN_L if side > 0 else SHIN_R, 1.0)]},
            {'y': -0.845, 'cx': side * 0.11, 'rx': 0.068, 'rz': 0.072, 'w': [(SHIN_L if side > 0 else SHIN_R, 1.0)]},
            {'y': -0.825, 'cx': side * 0.11, 'rx': 0.065, 'rz': 0.069, 'w': [(SHIN_L if side > 0 else SHIN_R, 1.0)]},
        ]
        loft(mesh, cuff, 14, 'denim', weights=None, cap_bottom=True, cap_top=False)
        # Outer side seam.
        pts = [(side * 0.210, -0.10, 0.0), (side * 0.202, -0.30, 0.0), (side * 0.194, -0.48, 0.0),
               (side * 0.184, -0.70, 0.0), (side * 0.174, -0.84, 0.0)]
        tube(mesh, pts, 0.003, 'denim', lambda i, n, p: w_leg_y(p[1], side),
             seg=4, cap=True, outward=(side, 0, 0))


def add_noah_sneakers(mesh):
    for side in (1, -1):
        cx = side * 0.11
        w = [(SHIN_L if side > 0 else SHIN_R, 1.0)]
        # Sole slab.
        sole = []
        for z, rx, ry, cy in (
            (-0.100, 0.050, 0.014, -0.936),
            (-0.050, 0.064, 0.015, -0.936),
            (0.020, 0.070, 0.015, -0.936),
            (0.100, 0.072, 0.015, -0.936),
            (0.165, 0.066, 0.014, -0.938),
            (0.205, 0.048, 0.012, -0.940),
        ):
            sole.append({'z': z, 'cx': cx, 'cy': cy, 'rx': rx, 'ry': ry, 'w': w})
        _loft_z(mesh, sole, 14, 'sole', round_exp=0.62)
        # Upper.
        upper = []
        for z, rx, ry, cy in (
            (-0.095, 0.048, 0.038, -0.900),
            (-0.055, 0.060, 0.048, -0.892),
            (0.005, 0.066, 0.054, -0.886),
            (0.065, 0.068, 0.054, -0.888),
            (0.120, 0.066, 0.048, -0.896),
            (0.165, 0.056, 0.038, -0.906),
            (0.195, 0.040, 0.024, -0.918),
        ):
            upper.append({'z': z, 'cx': cx, 'cy': cy, 'rx': rx, 'ry': ry, 'w': w})
        _loft_z(mesh, upper, 14, 'shoe', round_exp=0.62)
        # White toe cap.
        toe = []
        for z, rx, ry, cy in (
            (0.180, 0.052, 0.034, -0.912),
            (0.194, 0.044, 0.027, -0.916),
            (0.204, 0.032, 0.018, -0.923),
        ):
            toe.append({'z': z, 'cx': cx, 'cy': cy, 'rx': rx, 'ry': ry, 'w': w})
        _loft_z(mesh, toe, 12, 'shoe', round_exp=0.62, uv_rect=(0.02, 0.0, 0.46, 1.0))
        # Tongue.
        panel(mesh, [(cx - 0.034, -0.834, 0.020), (cx + 0.034, -0.834, 0.020),
                     (cx + 0.030, -0.850, 0.095), (cx - 0.030, -0.850, 0.095)],
              'shoe', w, uv_rect=(0.05, 0.1, 0.45, 0.9))
        # Laces.
        for i in range(3):
            z = 0.040 + i * 0.026
            y = -0.834 - i * 0.004
            pts = [(cx - 0.036, y, z), (cx, y - 0.005, z + 0.004), (cx + 0.036, y, z)]
            tube(mesh, pts, 0.0035, 'tank', w, seg=5, cap=True, outward=(0, 1, 0))
        # Heel tab.
        box(mesh, (cx, -0.852, -0.090), (0.044, 0.050, 0.010), 'shoe', w, uv_rect=(0.02, 0.1, 0.46, 0.9))
        # Side stripe.
        for sx in (1, -1):
            pts = [(cx + sx * 0.064, -0.886, -0.040), (cx + sx * 0.070, -0.880, 0.040),
                   (cx + sx * 0.066, -0.892, 0.120)]
            tube(mesh, pts, 0.005, 'shoe', w, seg=5, cap=True, outward=(sx, 0, 0),
                 uv_fn=lambda t, a: uv('shoe', 0.55 + 0.4 * a, t))
        # Ankle collar.
        collar = [
            {'y': -0.850, 'cx': cx, 'rx': 0.060, 'rz': 0.064, 'w': w},
            {'y': -0.820, 'cx': cx, 'rx': 0.058, 'rz': 0.062, 'w': w},
        ]
        loft(mesh, collar, 12, 'shoe', weights=None, cap_bottom=False, cap_top=False)


def _loft_z(mesh, sections, seg, region, round_exp=0.62, uv_rect=None):
    """Loft along Z (heel -> toe), sections: z, cx, cy, rx, ry, w."""
    idx = []
    for s in sections:
        ids = []
        for i in range(seg):
            a = (i / seg) * np.pi * 2.0
            ca, sa = np.cos(a), np.sin(a)
            x = s.get('cx', 0.0) + np.sign(ca) * abs(ca) ** round_exp * s['rx']
            y = s.get('cy', 0.0) + np.sign(sa) * abs(sa) ** round_exp * s['ry']
            if uv_rect:
                x0, y0, x1, y1 = uv_rect
                tuv = uv(region, x0 + (x1 - x0) * (i / seg), y0 + (y1 - y0) * ((s['z'] + 0.1) / 0.32))
            else:
                tuv = uv(region, i / seg, (s['z'] + 0.1) / 0.32)
            ids.append(mesh.add_vert((x, y, s['z']), tuv, s['w']))
        idx.append(ids)
    for j in range(len(idx) - 1):
        lo, hi = idx[j], idx[j + 1]
        for i in range(seg):
            k = (i + 1) % seg
            mesh.add_quad(lo[i], lo[k], hi[k], hi[i])
    # caps
    for j, flip in ((0, True), (len(idx) - 1, False)):
        s = sections[j]
        c = mesh.add_vert((s.get('cx', 0.0), s.get('cy', 0.0), s['z']), uv(region, 0.5, 0.5), s['w'])
        for i in range(seg):
            k = (i + 1) % seg
            if flip:
                mesh.add_face(c, idx[j][k], idx[j][i])
            else:
                mesh.add_face(c, idx[j][i], idx[j][k])


def add_noah_hair(mesh):
    w = [(HEAD, 1.0)]
    # Rounded scalp cap with a raised top and open face.
    rings = [
        {'y': 0.650, 'rx': 0.100, 'rz': 0.106, 'cz': -0.012, 'w': w, 'a0': 1.20, 'a1': 5.08},
        {'y': 0.685, 'rx': 0.107, 'rz': 0.113, 'cz': -0.012, 'w': w, 'a0': 0.98, 'a1': 5.30},
        {'y': 0.722, 'rx': 0.113, 'rz': 0.119, 'cz': -0.012, 'w': w, 'a0': 0.65, 'a1': 5.63},
        {'y': 0.760, 'rx': 0.112, 'rz': 0.117, 'cz': -0.010, 'w': w, 'a0': 0.0, 'a1': 6.283},
        {'y': 0.792, 'rx': 0.094, 'rz': 0.100, 'cz': -0.008, 'w': w, 'a0': 0.0, 'a1': 6.283},
        {'y': 0.818, 'rx': 0.058, 'rz': 0.064, 'cz': -0.006, 'w': w, 'a0': 0.0, 'a1': 6.283},
        {'y': 0.832, 'rx': 0.024, 'rz': 0.028, 'cz': -0.004, 'w': w, 'a0': 0.0, 'a1': 6.283},
    ]
    idx = []
    for j, ring in enumerate(rings):
        a0, a1 = ring['a0'], ring['a1']
        if abs((a1 - a0) - 2 * np.pi) < 1e-6:
            a1 = a0 + 6.28
        ids = []
        for i in range(24):
            u = i / 23
            a = a0 + (a1 - a0) * u
            x = ring['rx'] * np.sin(a)
            z = ring['cz'] + ring['rz'] * np.cos(a)
            ids.append(mesh.add_vert((x, ring['y'], z), uv('hair', u, j / (len(rings) - 1)), w))
        idx.append(ids)
    for j in range(len(idx) - 1):
        lo, hi = idx[j], idx[j + 1]
        for i in range(23):
            mesh.add_quad(lo[i], lo[i + 1], hi[i + 1], hi[i])

    # Layered swept locks: a side part on the right with the fringe sweeping
    # across the forehead to the left, plus shorter locks at the temples.
    locks = [
        ([(0.062, 0.790, 0.058), (0.040, 0.782, 0.080), (0.000, 0.762, 0.098),
          (-0.045, 0.735, 0.100), (-0.086, 0.712, 0.089)], [0.016, 0.018, 0.016, 0.013, 0.007]),
        ([(0.070, 0.808, 0.046), (0.030, 0.812, 0.072), (-0.020, 0.798, 0.089),
          (-0.070, 0.770, 0.084), (-0.100, 0.744, 0.065)], [0.015, 0.017, 0.015, 0.012, 0.006]),
        ([(0.052, 0.824, 0.026), (0.010, 0.832, -0.002), (-0.040, 0.816, -0.032),
          (-0.080, 0.788, -0.057)], [0.014, 0.016, 0.014, 0.006]),
        ([(0.078, 0.775, 0.050), (0.096, 0.748, 0.060), (0.100, 0.715, 0.058),
          (0.094, 0.690, 0.048)], [0.014, 0.013, 0.010, 0.006]),
        ([(-0.080, 0.770, 0.048), (-0.098, 0.745, 0.056), (-0.100, 0.712, 0.052),
          (-0.094, 0.688, 0.042)], [0.013, 0.012, 0.009, 0.005]),
        ([(0.032, 0.792, 0.076), (0.006, 0.778, 0.094), (-0.024, 0.754, 0.101),
          (-0.056, 0.726, 0.098)], [0.013, 0.014, 0.012, 0.006]),
        ([(0.078, 0.792, 0.040), (0.050, 0.790, 0.068), (0.016, 0.774, 0.090),
          (-0.016, 0.752, 0.099)], [0.013, 0.014, 0.012, 0.006]),
    ]
    for pts, radii in locks:
        tube(mesh, pts, radii, 'hair', w, seg=10, cap=True, outward=(0, 0, 1))

    # Side and back locks cover the cap edge and add volume.
    for side in (1, -1):
        tube(mesh, [(side * 0.100, 0.735, 0.035), (side * 0.108, 0.705, 0.018),
                    (side * 0.104, 0.678, 0.010), (side * 0.096, 0.658, 0.012)],
             [0.016, 0.016, 0.013, 0.007], 'hair', w, seg=10, cap=True, outward=(side, 0, 0))
        tube(mesh, [(side * 0.092, 0.760, -0.030), (side * 0.108, 0.730, -0.048),
                    (side * 0.108, 0.700, -0.060), (side * 0.100, 0.672, -0.070)],
             [0.016, 0.018, 0.014, 0.007], 'hair', w, seg=10, cap=True, outward=(side, 0, 0))
        # Thin sideburns.
        pts = [(side * 0.098, 0.700, 0.010), (side * 0.099, 0.675, 0.018), (side * 0.096, 0.652, 0.020)]
        tube(mesh, pts, [0.007, 0.006, 0.003], 'hair', w, seg=6, cap=True, outward=(side, 0, 0))


def add_noah_glasses(mesh):
    w = [(HEAD, 1.0)]
    y = 0.640
    z = 0.126
    for side in (1, -1):
        cx = side * 0.030
        # Big round frame in dark gunmetal, closer to the original.
        ring_tube(mesh, (cx, y, z), 0.030, 0.0030, 'frame', w, axis='z', seg=28, tube_seg=6)
        # Lens.
        disc(mesh, (cx, y, z - 0.001), 0.0274, 'eyes', w, seg=22, axis='z', glass=True)
        # Temple arm back to the ear.
        pts = [(side * 0.058, y + 0.002, z), (side * 0.084, y + 0.004, 0.074),
               (side * 0.100, y + 0.004, 0.022), (side * 0.100, y - 0.012, -0.005)]
        tube(mesh, pts, 0.0032, 'frame', w, seg=6, cap=True, outward=(side, 0, 0))
    # Bridge.
    pts = [(-0.004, y + 0.001, z), (0.0, y + 0.004, z + 0.002), (0.004, y + 0.001, z)]
    tube(mesh, pts, 0.0028, 'frame', w, seg=6, cap=True, outward=(0, 0, 1))


# ------------------------------------------------------------------ Riot Rex
def add_riot_vest(mesh):
    # Outer leather shell, open at the front.
    outer = []
    inner = []
    for y, rx, rz, gap in (
        (-0.030, 0.178, 0.126, 0.38),
        (0.030, 0.174, 0.122, 0.40),
        (0.110, 0.172, 0.120, 0.42),
        (0.200, 0.180, 0.124, 0.44),
        (0.290, 0.194, 0.130, 0.46),
        (0.370, 0.204, 0.134, 0.46),
        (0.425, 0.190, 0.128, 0.42),
        (0.450, 0.140, 0.112, 0.40),
    ):
        outer.append({'y': y, 'rx': rx, 'rz': rz, 'w': w_torso_y(y), 'a0': gap, 'a1': 2 * np.pi - gap})
        inner.append({'y': y, 'rx': rx - 0.008, 'rz': rz - 0.008, 'w': w_torso_y(y), 'a0': gap + 0.02, 'a1': 2 * np.pi - gap - 0.02})
    loft(mesh, outer, 20, 'leather', weights=None, arc='ring', superellipse=0.86)
    loft(mesh, inner, 20, 'tank', weights=None, arc='ring', superellipse=0.86, uv_fn=lambda u, v, r, i: uv('tank', u, v * 0.45))

    # Lapels folded outward along the front opening.
    for side in (1, -1):
        pts_top = []
        for y, rx, rz, gap in ((0.440, 0.210, 0.128, 0.40), (0.380, 0.210, 0.134, 0.46),
                               (0.290, 0.194, 0.130, 0.46), (0.200, 0.180, 0.124, 0.44),
                               (0.110, 0.172, 0.120, 0.42)):
            a = gap if side > 0 else 2 * np.pi - gap
            x = rx * np.sin(a)
            z = rz * np.cos(a)
            pts_top.append((x, y, z + 0.008))
        # Build a narrow strip from the opening edge outward.
        for i in range(len(pts_top) - 1):
            p0, p1 = np.array(pts_top[i]), np.array(pts_top[i + 1])
            out0 = np.array([side * 0.052, 0.0, 0.010])
            out1 = np.array([side * 0.056, 0.0, 0.010])
            corners = [tuple(p0), tuple(p0 + out0), tuple(p1 + out1), tuple(p1)]
            if side < 0:
                corners = [corners[1], corners[0], corners[3], corners[2]]
            panel(mesh, corners, 'leather', w_torso_y(p0[1]), uv_rect=(0.1, 0.1, 0.9, 0.9), double=True)

    # Collar around the back/sides of the neck.
    collar = [
        {'y': 0.445, 'rx': 0.128, 'rz': 0.108, 'cz': -0.012, 'w': [(TORSO, 1.0)], 'a0': 0.95, 'a1': 5.33},
        {'y': 0.485, 'rx': 0.118, 'rz': 0.100, 'cz': -0.014, 'w': [(TORSO, 1.0)], 'a0': 0.95, 'a1': 5.33},
    ]
    loft(mesh, collar, 14, 'leather', weights=None, arc='ring')

    # Leather shoulder pads with a narrow strap to the collar, plus spikes.
    for side in (1, -1):
        def wpad(p, side=side):
            return w_shoulder(p, side, arm_min=0.35, arm_max=0.60)
        ellipsoid_custom(mesh, (side * 0.188, 0.446, 0.0), (0.070, 0.040, 0.064), 'leather', None,
                         lat_seg=8, lon_seg=14, wfn=wpad)
        xs = [0.045, 0.085, 0.125, 0.160]
        ys = [0.474, 0.472, 0.464, 0.454]
        zs = [-0.055, 0.0, 0.055]
        yoff = [-0.012, 0.0, -0.012]
        for i in range(len(xs) - 1):
            for k in range(2):
                p00 = (side * xs[i], ys[i] + yoff[k], zs[k])
                p01 = (side * xs[i], ys[i] + yoff[k + 1], zs[k + 1])
                p11 = (side * xs[i + 1], ys[i + 1] + yoff[k + 1], zs[k + 1])
                p10 = (side * xs[i + 1], ys[i + 1] + yoff[k], zs[k])
                corners = [p00, p01, p11, p10]
                if side < 0:
                    corners = [corners[1], corners[0], corners[3], corners[2]]
                w = w_shoulder((side * (xs[i] + xs[i + 1]) * 0.5, 0.45, 0.0), side, arm_min=0.15, arm_max=0.35)
                panel(mesh, corners, 'leather', w, uv_rect=(0.1, 0.1, 0.9, 0.9), double=True)
        for x, y, h in ((0.132, 0.478, 0.040), (0.168, 0.480, 0.052), (0.202, 0.470, 0.044)):
            base = (side * x, y, 0.0)
            tip = (side * (x + 0.008), y + h, 0.0)
            spike(mesh, base, tip, 0.011, 'metal', w_shoulder(base, side, arm_min=0.35, arm_max=0.60), seg=6)
        for z in (-0.052, 0.0, 0.052):
            ellipsoid_custom(mesh, (side * 0.208, 0.445, z), (0.006, 0.006, 0.006), 'metal',
                             w_shoulder((side * 0.208, 0.445, z), side, arm_min=0.35, arm_max=0.60), lat_seg=4, lon_seg=6)

    # Studs along the lapels.
    for side in (1, -1):
        for y, rx, rz, gap in ((0.405, 0.212, 0.132, 0.43), (0.340, 0.202, 0.132, 0.46),
                               (0.270, 0.190, 0.128, 0.46), (0.200, 0.180, 0.124, 0.44),
                               (0.130, 0.172, 0.120, 0.42)):
            a = gap if side > 0 else 2 * np.pi - gap
            x = rx * np.sin(a) + side * 0.025
            z = rz * np.cos(a) + 0.016
            ellipsoid_custom(mesh, (x, y, z), (0.007, 0.007, 0.007), 'metal',
                             w_torso_y(y), lat_seg=4, lon_seg=6)

    # Back patch.
    panel(mesh, [(-0.075, 0.330, -0.136), (0.075, 0.330, -0.136), (0.070, 0.200, -0.130), (-0.070, 0.200, -0.130)],
          'tank', [(TORSO, 1.0)], uv_rect=(0.05, 0.05, 0.95, 0.45), double=True)

    # Belt with buckle, studs and pouches.
    belt = [
        {'y': -0.024, 'rx': 0.176, 'rz': 0.138, 'w': [(PELVIS, 1.0)]},
        {'y': -0.010, 'rx': 0.172, 'rz': 0.134, 'w': [(PELVIS, 1.0)]},
        {'y': 0.002, 'rx': 0.170, 'rz': 0.132, 'w': [(PELVIS, 1.0)]},
    ]
    loft(mesh, belt, 18, 'leather', weights=None, cap_bottom=False, cap_top=False, superellipse=1.0)
    box(mesh, (0.0, -0.011, 0.142), (0.024, 0.020, 0.009), 'metal', [(PELVIS, 1.0)])
    box(mesh, (0.0, -0.011, 0.147), (0.017, 0.013, 0.004), 'leather', [(PELVIS, 1.0)])
    for i in range(10):
        a = 0.45 + i * (2 * np.pi - 0.9) / 9
        x = 0.176 * np.sin(a)
        z = 0.138 * np.cos(a)
        ellipsoid_custom(mesh, (x, -0.010, z), (0.007, 0.007, 0.007), 'metal',
                         [(PELVIS, 1.0)], lat_seg=4, lon_seg=6)

    # Hanging chain on the right hip.
    pts = [(-0.135, -0.005, 0.128), (-0.145, -0.050, 0.132), (-0.140, -0.100, 0.130),
           (-0.120, -0.145, 0.122), (-0.095, -0.165, 0.116), (-0.072, -0.140, 0.120),
           (-0.068, -0.095, 0.128), (-0.080, -0.050, 0.132), (-0.095, -0.005, 0.130)]
    tube(mesh, pts, 0.0042, 'frame', [(PELVIS, 1.0)], seg=6, cap=True, outward=(0, 0, 1))


def add_riot_pants(mesh):
    # Pelvis shell.
    rings = [
        {'y': -0.205, 'rx': 0.140, 'rz': 0.095, 'w': [(PELVIS, 1.0)]},
        {'y': -0.175, 'rx': 0.150, 'rz': 0.105, 'w': [(PELVIS, 1.0)]},
        {'y': -0.140, 'rx': 0.156, 'rz': 0.118, 'w': [(PELVIS, 1.0)]},
        {'y': -0.090, 'rx': 0.164, 'rz': 0.128, 'w': [(PELVIS, 1.0)]},
        {'y': -0.030, 'rx': 0.166, 'rz': 0.132, 'w': [(PELVIS, 1.0)]},
        {'y': 0.025, 'rx': 0.162, 'rz': 0.126, 'w': w_torso_y(0.025)},
        {'y': 0.050, 'rx': 0.156, 'rz': 0.118, 'w': w_torso_y(0.050)},
    ]
    loft(mesh, rings, 18, 'denim', weights=None, cap_bottom=True, cap_top=True, superellipse=1.0,
         uv_fn=lambda u, v, r, i: uv('denim', u, 0.02 + 0.30 * v))
    # Fly and pockets.
    panel(mesh, [(-0.012, 0.015, 0.134), (0.012, 0.015, 0.134), (0.012, -0.095, 0.135), (-0.012, -0.095, 0.135)],
          'denim', [(PELVIS, 1.0)], uv_rect=(0.35, 0.0, 0.65, 0.45))
    for side in (1, -1):
        cx = side * 0.076
        panel(mesh, [(cx - 0.042, 0.000, -0.134), (cx + 0.042, 0.000, -0.134),
                     (cx + 0.036, -0.070, -0.128), (cx - 0.036, -0.070, -0.128)],
              'denim', [(PELVIS, 1.0)], uv_rect=(0.1, 0.05, 0.9, 0.40))
    # Legs, slimmer and tucked into the boots.
    for side in (1, -1):
        rings = []
        for y, rx, rz in (
            (-0.055, 0.094, 0.100),
            (-0.120, 0.098, 0.104),
            (-0.220, 0.092, 0.098),
            (-0.330, 0.082, 0.088),
            (-0.420, 0.074, 0.080),
            (-0.480, 0.068, 0.074),
            (-0.540, 0.070, 0.076),
            (-0.620, 0.074, 0.080),
            (-0.700, 0.066, 0.072),
            (-0.760, 0.060, 0.066),
        ):
            rings.append({'y': y, 'cx': side * 0.11, 'rx': rx, 'rz': rz, 'w': w_leg_y(y, side)})
        rings.reverse()
        loft(mesh, rings, 14, 'denim', weights=None, cap_bottom=True, cap_top=True)


def add_riot_boots(mesh):
    for side in (1, -1):
        cx = side * 0.11
        w = [(SHIN_L if side > 0 else SHIN_R, 1.0)]
        # Sole.
        sole = []
        for z, rx, ry, cy in (
            (-0.100, 0.054, 0.014, -0.936),
            (-0.050, 0.068, 0.015, -0.936),
            (0.020, 0.074, 0.015, -0.936),
            (0.100, 0.076, 0.015, -0.936),
            (0.165, 0.070, 0.014, -0.938),
            (0.205, 0.050, 0.012, -0.940),
        ):
            sole.append({'z': z, 'cx': cx, 'cy': cy, 'rx': rx, 'ry': ry, 'w': w})
        _loft_z(mesh, sole, 14, 'sole', round_exp=0.62)
        # Foot upper.
        upper = []
        for z, rx, ry, cy in (
            (-0.095, 0.052, 0.044, -0.892),
            (-0.050, 0.064, 0.054, -0.884),
            (0.010, 0.070, 0.060, -0.878),
            (0.070, 0.072, 0.060, -0.880),
            (0.130, 0.070, 0.054, -0.888),
            (0.175, 0.060, 0.044, -0.898),
            (0.205, 0.040, 0.028, -0.912),
        ):
            upper.append({'z': z, 'cx': cx, 'cy': cy, 'rx': rx, 'ry': ry, 'w': w})
        _loft_z(mesh, upper, 14, 'shoe', round_exp=0.62)
        # Toe cap.
        toe = []
        for z, rx, ry, cy in (
            (0.140, 0.068, 0.050, -0.892),
            (0.180, 0.058, 0.040, -0.902),
            (0.208, 0.038, 0.026, -0.914),
        ):
            toe.append({'z': z, 'cx': cx, 'cy': cy, 'rx': rx, 'ry': ry, 'w': w})
        _loft_z(mesh, toe, 12, 'shoe', round_exp=0.62)
        # Tall shaft.
        shaft = [
            {'y': -0.870, 'cx': cx, 'rx': 0.066, 'rz': 0.070, 'w': w},
            {'y': -0.800, 'cx': cx, 'rx': 0.068, 'rz': 0.072, 'w': w},
            {'y': -0.720, 'cx': cx, 'rx': 0.072, 'rz': 0.076, 'w': w},
            {'y': -0.640, 'cx': cx, 'rx': 0.078, 'rz': 0.082, 'w': w},
            {'y': -0.570, 'cx': cx, 'rx': 0.082, 'rz': 0.086, 'w': w},
            {'y': -0.545, 'cx': cx, 'rx': 0.084, 'rz': 0.088, 'w': w},
        ]
        loft(mesh, shaft, 14, 'shoe', weights=None, cap_bottom=True, cap_top=True)
        # Three leather straps with metal buckles.
        for y, rx, rz in ((-0.790, 0.070, 0.074), (-0.680, 0.076, 0.080), (-0.585, 0.083, 0.087)):
            strap = [
                {'y': y - 0.016, 'cx': cx, 'rx': rx, 'rz': rz, 'w': w},
                {'y': y + 0.016, 'cx': cx, 'rx': rx, 'rz': rz, 'w': w},
            ]
            loft(mesh, strap, 14, 'leather', weights=None, cap_bottom=False, cap_top=False)
            box(mesh, (cx + side * (rx + 0.004), y, 0.0), (0.010, 0.030, 0.022), 'frame', w)
        # Laces up the front.
        for i in range(3):
            y = -0.830 + i * 0.042
            z = 0.072 - i * 0.002
            pts = [(cx - 0.038, y, z), (cx, y + 0.004, z + 0.008), (cx + 0.038, y, z)]
            tube(mesh, pts, 0.0030, 'tank', w, seg=5, cap=True, outward=(0, 0, 1),
                 uv_fn=lambda t, a: uv('tank', a, 0.62 + 0.30 * t))


def add_riot_wraps(mesh):
    for side in (1, -1):
        bone = ARM_LL if side > 0 else ARM_LR
        w = [(bone, 1.0)]
        # Bandage wraps around the wrist and lower forearm.
        rings = []
        for y, rx, rz in ((-0.140, 0.036, 0.036), (-0.125, 0.038, 0.038), (-0.110, 0.040, 0.040),
                          (-0.095, 0.042, 0.042), (-0.080, 0.044, 0.044)):
            rings.append({'y': y, 'cx': side * 0.25, 'rx': rx, 'rz': rz, 'w': w})
        loft(mesh, rings, 12, 'tank', weights=None, cap_bottom=True, cap_top=True,
             uv_fn=lambda u, v, r, i: uv('tank', u, 0.56 + 0.38 * v))


def add_riot_mohawk(mesh):
    w = [(HEAD, 1.0)]
    # Shaved scalp cap (stubble) covering the top/back/sides above the hairline.
    rings = [
        {'y': 0.615, 'rx': 0.094, 'rz': 0.100, 'cz': -0.012, 'w': w, 'a0': 1.15, 'a1': 5.13},
        {'y': 0.660, 'rx': 0.102, 'rz': 0.108, 'cz': -0.012, 'w': w, 'a0': 1.05, 'a1': 5.23},
        {'y': 0.700, 'rx': 0.109, 'rz': 0.115, 'cz': -0.010, 'w': w, 'a0': 0.95, 'a1': 5.33},
        {'y': 0.740, 'rx': 0.109, 'rz': 0.115, 'cz': -0.008, 'w': w, 'a0': 0.0, 'a1': 6.283},
        {'y': 0.775, 'rx': 0.089, 'rz': 0.095, 'cz': -0.006, 'w': w, 'a0': 0.0, 'a1': 6.283},
        {'y': 0.795, 'rx': 0.048, 'rz': 0.054, 'cz': -0.004, 'w': w, 'a0': 0.0, 'a1': 6.283},
    ]
    idx = []
    for j, ring in enumerate(rings):
        a0, a1 = ring['a0'], ring['a1']
        if abs((a1 - a0) - 2 * np.pi) < 1e-6:
            a1 = a0 + 6.28
        ids = []
        for i in range(16):
            u = i / 15
            a = a0 + (a1 - a0) * u
            x = ring['rx'] * np.sin(a)
            z = ring['cz'] + ring['rz'] * np.cos(a)
            ids.append(mesh.add_vert((x, ring['y'], z), uv_stubble(u, j / (len(rings) - 1)), w))
        idx.append(ids)
    for j in range(len(idx) - 1):
        lo, hi = idx[j], idx[j + 1]
        for i in range(15):
            mesh.add_quad(lo[i], lo[i + 1], hi[i + 1], hi[i])

    # Low ridge of hair along the midline to root the spikes and hide the cap seam.
    ridge_pts = [(0.0, 0.715, 0.086), (0.0, 0.748, 0.062), (0.0, 0.780, 0.020),
                 (0.0, 0.788, -0.020), (0.0, 0.778, -0.060), (0.0, 0.750, -0.095),
                 (0.0, 0.708, -0.116)]
    tube(mesh, ridge_pts, [0.020, 0.026, 0.028, 0.028, 0.026, 0.022, 0.014], 'hair', w, seg=7, cap=True, outward=(0, 1, 0))

    # Main mohawk spikes: tall, swept up and back, starting at the hairline.
    spikes = [
        # base y, base z, tip y, tip z, radius, bend y, bend z
        (0.708, 0.092, 0.820, 0.118, 0.020, 0.006, 0.006),
        (0.732, 0.082, 0.905, 0.112, 0.026, 0.008, 0.006),
        (0.750, 0.060, 0.958, 0.084, 0.030, 0.010, 0.004),
        (0.766, 0.032, 0.995, 0.052, 0.034, 0.010, 0.002),
        (0.778, 0.004, 1.018, 0.012, 0.036, 0.010, 0.000),
        (0.786, -0.026, 1.028, -0.028, 0.036, 0.008, -0.006),
        (0.782, -0.056, 1.016, -0.076, 0.034, 0.006, -0.010),
        (0.770, -0.086, 0.988, -0.122, 0.030, 0.004, -0.012),
        (0.750, -0.110, 0.945, -0.168, 0.026, 0.002, -0.012),
        (0.722, -0.122, 0.890, -0.198, 0.022, 0.000, -0.010),
        (0.694, -0.108, 0.810, -0.190, 0.018, 0.000, -0.008),
    ]
    for by, bz, ty, tz, rad, bendy, bendz in spikes:
        spike(mesh, (0.0, by, bz), (0.0, ty, tz), rad, 'hair', w, seg=7, bend=(0.0, bendy, bendz))
    # Side fins widen the mohawk into a fan so it reads clearly from the front.
    for side in (1, -1):
        for by, bz, ty, tz, rad, out_x in (
            (0.700, 0.092, 0.814, 0.110, 0.018, 0.074),
            (0.728, 0.078, 0.904, 0.088, 0.024, 0.096),
            (0.750, 0.048, 0.958, 0.052, 0.028, 0.110),
            (0.766, 0.014, 0.992, 0.006, 0.030, 0.116),
            (0.780, -0.024, 1.004, -0.034, 0.030, 0.112),
            (0.774, -0.060, 0.984, -0.086, 0.028, 0.104),
            (0.758, -0.094, 0.940, -0.140, 0.024, 0.092),
            (0.734, -0.116, 0.882, -0.184, 0.020, 0.076),
        ):
            spike(mesh, (side * 0.016, by, bz), (side * out_x, ty, tz), rad, 'hair', w, seg=6,
                  bend=(side * 0.006, 0.006, 0.0))
        # Front fan spikes lean outward at the hairline.
        for by, bz, ty, tz, rad, out_x in (
            (0.704, 0.094, 0.844, 0.116, 0.020, 0.070),
            (0.726, 0.080, 0.905, 0.096, 0.024, 0.088),
        ):
            spike(mesh, (side * 0.020, by, bz), (side * out_x, ty, tz), rad, 'hair', w, seg=6,
                  bend=(side * 0.005, 0.006, 0.0))


def add_riot_choker(mesh):
    w = w_neck_y(0.485)
    ring_tube(mesh, (0.0, 0.485, 0.0), 0.056, 0.010, 'leather', w, axis='y', seg=20, tube_seg=6)
    for a in (-0.55, 0.0, 0.55):
        x = 0.058 * np.sin(a)
        z = 0.058 * np.cos(a)
        ellipsoid_custom(mesh, (x, 0.485, z), (0.006, 0.006, 0.006), 'metal', w, lat_seg=4, lon_seg=6)


def add_riot_piercings(mesh):
    w = [(HEAD, 1.0)]
    # Nose ring.
    ring_tube(mesh, (0.0, 0.612, 0.130), 0.0075, 0.0022, 'metal', w, axis='z', seg=16, tube_seg=5)
    # Lip ring on the right side of the mouth.
    ring_tube(mesh, (0.032, 0.574, 0.121), 0.0050, 0.0019, 'metal', w, axis='z', seg=14, tube_seg=5)
    # Eyebrow bar.
    pts = [(0.030, 0.676, 0.112), (0.046, 0.683, 0.105)]
    tube(mesh, pts, 0.0028, 'metal', w, seg=5, cap=True, outward=(0, 0, 1))
    ellipsoid_custom(mesh, (0.030, 0.676, 0.114), (0.0045, 0.0045, 0.0045), 'metal', w, lat_seg=4, lon_seg=6)
    ellipsoid_custom(mesh, (0.046, 0.683, 0.107), (0.0045, 0.0045, 0.0045), 'metal', w, lat_seg=4, lon_seg=6)
    # Ear rings.
    for side in (1, -1):
        ring_tube(mesh, (side * 0.094, 0.626, 0.000), 0.008, 0.0024, 'metal', w, axis='x', seg=14, tube_seg=5)
