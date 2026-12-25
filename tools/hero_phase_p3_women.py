"""Phase 03 art pass: Jungle Jinx, Midnight Mercy and Crash Nurse.

Custom Phase 03 geometry (no Quaternius retarget) on the OUCH 11-body rig plus
the existing helper bones, with a repainted atlas per character.  A shared
anatomy core (torso/head tables, planar face decal painter, arm/hand/leg
builders) is parameterised per woman so faces, stances, builds and garment
cuts all differ.  Source facets and helper bone names stay unchanged.
"""
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from hero_mesh import (
    PELVIS, TORSO, HEAD, ARM_UL, ARM_LL, ARM_UR, ARM_LR,
    THIGH_L, SHIN_L, THIGH_R, SHIN_R, blend,
)
from hero_v2_atlas import uv, uv_frame, uv_brow, REGIONS, BROW_RECT, FRAME_RECT, W, H
from hero_v2_parts import (
    ellipsoid_custom, tube, panel, box, w_torso_y, w_leg_y, w_arm_y, w_shoulder,
    w_neck_y, smooth, clamp,
)
from hero_phase_p2_viper import (
    _se, _interp, _vnoise, _cloth, loft_fb, partial_loft, loft_z, _ring,
    FACE_RECT, FACE_X, FACE_TOP, FACE_SPAN,
)

MAP_RECTS = {
    'centre': (512, 0, 768, 256),
    'left': (512, 256, 768, 512),
    'right': (512, 512, 768, 768),
}


def uv_face(x, y):
    u = clamp(0.5 + x / FACE_SPAN, 0.0, 0.9998)
    v = clamp((FACE_TOP - y) / FACE_SPAN, 0.0, 0.9998)
    x0, y0, x1, y1 = FACE_RECT
    return ((x0 + u * (x1 - x0)) / W, (y0 + v * (y1 - y0)) / H)


def uv_rect(rect, u, v):
    x0, y0, x1, y1 = rect
    u = min(0.9998, max(0.0, float(u)))
    v = min(0.9998, max(0.0, float(v)))
    return ((x0 + (x1 - x0) * u) / W, (y0 + (y1 - y0) * v) / H)


# ===================================================================== anatomy core
class Body:
    def __init__(self, torso, head, arm_cx=0.250, arm_r=1.0, leg_cx=0.104, leg_r=1.0,
                 hand_cx=0.248, hand_s=1.0, face_push=(1.0, 1.0, 1.0), neck=(1.0, 1.0)):
        self.torso = torso
        self.head = head
        self.arm_cx = arm_cx
        self.arm_r = arm_r
        self.leg_cx = leg_cx
        self.leg_r = leg_r
        self.hand_cx = hand_cx
        self.hand_s = hand_s
        self._push = face_push
        self.neck = neck

    def torso_at(self, y):
        return _interp(self.torso, y)

    def torso_point(self, y, a, off=0.0):
        rx, rzf, rzb, cz = self.torso_at(y)
        sa, ca = _se(math.sin(a), 0.92), _se(math.cos(a), 0.92)
        rz = rzf if ca >= 0 else rzb
        return ((rx + off) * sa, y, cz + (rz + off) * ca)

    def torso_front_z(self, y, x, off=0.0):
        rx, rzf, _, cz = self.torso_at(y)
        rx += off
        rz = rzf + off
        sa = min(1.0, abs(x) / max(rx, 1e-5)) ** (1.0 / 0.92)
        ca = max(0.0, 1.0 - sa * sa) ** 0.5
        return cz + rz * (ca ** 0.92)

    def head_at(self, y):
        return _interp(self.head, y)

    def head_surface(self, a, y, off=0.0):
        rx, zf, zb, cz = self.head_at(y)
        sa, ca = _se(math.sin(a), 0.92), _se(math.cos(a), 0.88)
        zr = (zf if ca >= 0 else zb)
        return ((rx + off) * sa, y, cz + (zr + off) * ca)

    def face_z(self, x, y):
        rx, zf, _, cz = self.head_at(y)
        sa = min(1.0, abs(x) / max(rx, 1e-4)) ** (1.0 / 0.92)
        ca = max(0.0, 1.0 - sa * sa) ** 0.5
        return cz + zf * (ca ** 0.88)

    def face_push(self, x, y):
        lip, brow, chin = self._push
        z = 0.0
        z += 0.0034 * lip * math.exp(-(x / 0.017) ** 2) * math.exp(-((y - 0.6520) / 0.0065) ** 2)
        z += 0.0012 * brow * math.exp(-(x / 0.050) ** 2) * math.exp(-((y - 0.7245) / 0.0060) ** 2)
        z += 0.0032 * chin * math.exp(-(x / 0.017) ** 2) * math.exp(-((y - 0.6100) / 0.0110) ** 2)
        return z

    def face_pt(self, x, y, lift=0.0):
        return (x, y, self.face_z(x, y) + self._push_z(x, y) + lift)



def _shell(B, y, ox=0.0, of=0.0, ob=0.0, w=None, cx=0.0, extra=None):
    rx, rzf, rzb, cz = B.torso_at(y)
    if extra is not None:
        rx += extra[0]; rzf += extra[1]; rzb += extra[1]
    return {'y': y, 'cx': cx, 'cz': cz, 'rx': rx + ox, 'rz': rzf + of, 'rzb': rzb + ob, 'w': w}


def _interp_any(table, y):
    t = table if table[0][0] <= table[-1][0] else table[::-1]
    return _interp(t, y)


def _blend2(wa, wb, t):
    d = {}
    for k, v in wa.items():
        d[k] = d.get(k, 0.0) + v * t
    for k, v in wb.items():
        d[k] = d.get(k, 0.0) + v * (1.0 - t)
    return {k: v for k, v in d.items() if v > 1e-6}


def w_skirt(y):
    t = smooth(0.06, 0.15, y)
    return blend((TORSO, t), (PELVIS, 1.0 - t))


def w_arm_pt(x, y, side, z=0.0):
    if y >= 0.300:
        return w_shoulder((x, y, z), side, 0.22, 0.90)
    return w_arm_y(y, side)


HEAD_RING_Y = None


def add_head_p3(m, B, look_key, seg=30):
    w = [(HEAD, 1.0)]
    idx = []
    for (y, rx, zf, zb, cz) in B.head:
        ids = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            p = B.head_surface(a, y)
            if p[2] > 0.04:
                p = (p[0], p[1], p[2] + B.face_push(p[0], p[1]))
            ids.append(m.add_vert(p, uv_face(p[0], p[1]), w))
        idx.append(ids)
    for j in range(len(idx) - 1):
        lo, hi = idx[j], idx[j + 1]
        for i in range(seg):
            k = (i + 1) % seg
            m.add_quad(lo[i], lo[k], hi[k], hi[i])
    y0, _, _, _, cz0 = B.head[0]
    c0 = m.add_vert((0.0, y0 - 0.004, cz0 + 0.004), uv_face(0.0, y0 - 0.004), w)
    for i in range(seg):
        k = (i + 1) % seg
        m.add_face(c0, idx[0][k], idx[0][i])
    y1, _, _, _, cz1 = B.head[-1]
    c1 = m.add_vert((0.0, y1 + 0.003, cz1), uv_face(0.0, y1 + 0.003), w)
    for i in range(seg):
        k = (i + 1) % seg
        m.add_face(c1, idx[-1][i], idx[-1][k])
    # ears
    ex = B.head[6][1] * 0.965
    for side in (1, -1):
        ellipsoid_custom(m, (side * ex, 0.6935, -0.003), (0.0062, 0.0195, 0.0108), 'skin', w,
                         lat_seg=5, lon_seg=8, uv_fn=lambda u, v: uv('skin', 0.10 + 0.25 * u, 0.15 + 0.3 * v))
    # neck
    nw = B.neck
    neck = [
        _ring(0.444, 0.070 * nw[0], 0.062 * nw[1], 0.062 * nw[1], -0.014, w_neck_y(0.444)),
        _ring(0.488, 0.056 * nw[0], 0.053 * nw[1], 0.053 * nw[1], -0.011, w_neck_y(0.488)),
        _ring(0.535, 0.050 * nw[0], 0.049 * nw[1], 0.049 * nw[1], -0.007, w_neck_y(0.535)),
        _ring(0.585, 0.049 * nw[0], 0.050 * nw[1], 0.050 * nw[1], -0.002, w_neck_y(0.585)),
        _ring(0.630, 0.050 * nw[0], 0.052 * nw[1], 0.052 * nw[1], 0.002, w_neck_y(0.630)),
        _ring(0.660, 0.052 * nw[0], 0.051 * nw[1], 0.051 * nw[1], 0.004, w_neck_y(0.660)),
    ]
    loft_fb(m, neck, 14, 'skin', uv_fn=lambda u, v, j, i: uv('skin', 0.2 + 0.5 * u, 0.30 + 0.35 * v))
    # sculpted nose
    nw2 = look_key.get('nose_w', 1.0)
    fz = lambda x, y: B.face_z(x, y) + B.face_push(x, y)
    nose_pts = [(0.0, 0.7140, fz(0.0, 0.7140) - 0.0002), (0.0, 0.7040, fz(0.0, 0.7040) + 0.0028),
                (0.0, 0.6945, fz(0.0, 0.6945) + 0.0054), (0.0, 0.6865, fz(0.0, 0.6865) + 0.0068),
                (0.0, 0.6810, fz(0.0, 0.6810) + 0.0074)]
    tube(m, nose_pts, [0.0015, 0.0031, 0.0040, 0.0048, 0.0052 * nw2], 'skin', w, seg=8, cap=True,
         outward=(0, 0, 1), uv_fn=lambda t, a: uv('skin', 0.3 + 0.25 * (0.5 + 0.5 * math.cos(2 * math.pi * a)), 0.55 + 0.2 * t))
    ellipsoid_custom(m, (0.0, 0.6802, fz(0.0, 0.6802) + 0.0066), (0.0052 * nw2, 0.0043, 0.0050), 'skin', w,
                     lat_seg=5, lon_seg=10, uv_fn=lambda u, v: uv('skin', 0.35, 0.55 + 0.15 * v))
    for side in (1, -1):
        ax = side * 0.0060 * nw2
        ellipsoid_custom(m, (ax, 0.6772, fz(ax, 0.6772) + 0.0034), (0.0030 * nw2, 0.0026, 0.0034), 'skin', w,
                         lat_seg=4, lon_seg=8, uv_fn=lambda u, v: uv('skin', 0.35, 0.62 + 0.1 * v))
    # painted-feature lashes as thin sculpted strips on the face surface
    ls = look_key.get('lash3d')
    if ls:
        for sgn, exx in ((-1.0, -0.0315), (1.0, 0.0315)):
            pts, rad = [], []
            for k, (dx, dy, rr) in enumerate(ls['edge']):
                px = exx + sgn * dx
                py = ls['ey'] + dy
                pts.append((px, py, fz(px, py) + 0.0012))
                rad.append(rr)
            tube(m, pts, rad, 'frame', w, seg=5, cap=True, outward=(0, 0, 1),
                 uv_fn=lambda t, a: uv_brow(0.2 + 0.5 * ((a + 1) % 1), 0.25 + 0.3 * t))


ARM_R = [(0.477, 0.16), (0.462, 0.52), (0.452, 0.84), (0.438, 0.96), (0.420, 1.00), (0.390, 1.00), (0.345, 0.95),
         (0.300, 0.90), (0.255, 0.88), (0.200, 0.88), (0.140, 0.85), (0.075, 0.77), (0.015, 0.70),
         (-0.045, 0.64), (-0.095, 0.58), (-0.135, 0.54)]


def add_arm_p3(m, B, side, region='skin', y0=0.434, y1=-0.135, off=0.0, rscale=1.0, seg=14,
               cap_top=True, cap_bottom=False, uv_fn=None, base=0.050):
    cx0 = side * (B['arm_cx'] if isinstance(B, dict) else B.arm_cx)
    ar = B['arm_r'] if isinstance(B, dict) else B.arm_r
    br = base * ar
    idx = []
    rows = [(y, mul) for y, mul in ARM_R if y1 - 1e-6 <= y <= y0 + 1e-6]
    rows.sort(key=lambda r: r[0])
    for y, mul in rows:
        rr = br * mul * rscale + off
        cx = cx0 - side * 0.020 * smooth(0.385, 0.428, y)
        w = w_arm_pt(cx0, y, side)
        ids = []
        for i in range(seg):
            u = i / seg
            a = 2 * math.pi * u
            sx, cz = _se(math.sin(a), 0.96), _se(math.cos(a), 0.92)
            p = (cx + rr * sx, y, 0.004 + rr * 0.92 * cz)
            tuv = uv_fn(u, 0.05 + 0.9 * ((y - y1) / max(1e-5, (y0 - y1)))) if uv_fn else uv(region, u, 0.05 + 0.9 * ((y - y1) / max(1e-5, (y0 - y1))))
            ids.append(m.add_vert(p, tuv, w))
        idx.append((y, rr, ids))
    for j in range(len(idx) - 1):
        lo, hi = idx[j][2], idx[j + 1][2]
        for i in range(seg):
            k = (i + 1) % seg
            m.add_quad(lo[i], lo[k], hi[k], hi[i])
    if cap_top:
        y, rr, ids = idx[-1]
        w = w_arm_pt(cx0, y, side)
        c = m.add_vert((cx0 - side * 0.020 * smooth(0.385, 0.428, y), y, 0.004), uv_fn(0.5, 0.5) if uv_fn else uv(region, 0.5, 0.5), w)
        for i in range(seg):
            k = (i + 1) % seg
            m.add_face(c, ids[k], ids[i])
    if cap_bottom:
        y, rr, ids = idx[0]
        w = w_arm_pt(cx0, y, side)
        c = m.add_vert((cx, y, 0.004), uv_fn(0.5, 0.05) if uv_fn else uv(region, 0.5, 0.05), w)
        for i in range(seg):
            k = (i + 1) % seg
            m.add_face(c, ids[i], ids[k])
    # rounded deltoid cap bridging torso and arm (avoids a mannequin seam)
    ub = ARM_UL if side > 0 else ARM_UR
    wsh = blend((TORSO, 0.50), (ub, 0.50))
    ellipsoid_custom(m, (side * (B['arm_cx'] if isinstance(B, dict) else B.arm_cx) - side * 0.030, 0.410, 0.002),
                     (0.066 * ar * rscale + off, 0.054 * ar * rscale + off, 0.052 * ar * rscale + off),
                     region, wsh, lat_seg=7, lon_seg=12,
                     uv_fn=lambda u, v: uv_fn(u, 0.80 + 0.15 * v) if uv_fn else uv(region, u, 0.76 + 0.12 * v))
    return idx


def add_hand_p3(m, side, cx=None, region='skin', hs=1.0, curl_add=0.0, sweep=0.0):
    """Wrist -> palm -> knuckles -> four relaxed curved fingers + thumb."""
    suffix = 'L' if side > 0 else 'R'
    bone = ARM_LL if side > 0 else ARM_LR
    w = [(bone, 1.0)]
    if cx is None:
        cx = side * 0.248
    v0 = len(m.pos)

    def huv(u, v):
        return uv(region, 0.3 + 0.35 * u, 0.10 + 0.50 * v)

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
    pregs = [_ring(y, rx * hs, rz * hs, rz * hs, cz, w, cx=cxc) for y, cxc, cz, rx, rz in palm]
    loft_fb(m, pregs, 14, region, superellipse=0.82, cap_bottom=True, cap_top=True,
            uv_fn=lambda u, v, j, i: huv(u, v))
    ellipsoid_custom(m, (cx - side * 0.007, -0.1760, 0.0245), (0.0118 * hs, 0.0215 * hs, 0.0140), region, w,
                     lat_seg=5, lon_seg=8, uv_fn=lambda u, v: huv(u, 0.25 + 0.3 * v))
    ellipsoid_custom(m, (cx - side * 0.012, -0.1885, 0.0345), (0.0085 * hs, 0.0105 * hs, 0.0085 * hs), region, w,
                     lat_seg=4, lon_seg=8, uv_fn=lambda u, v: huv(u, 0.4 + 0.25 * v))
    v_palm_end = len(m.pos)
    m.wrist_spans.append((v0, v_palm_end, suffix))

    fingers = [
        ('index', 0.0330, -0.2150, 0.0820, 0.0088, 0.0048, 40.0, 0.0040),
        ('middle', 0.0152, -0.2175, 0.0900, 0.0092, 0.0012, 47.0, 0.0035),
        ('ring', -0.0032, -0.2160, 0.0850, 0.0086, -0.0022, 53.0, 0.0030),
        ('little', -0.0212, -0.2115, 0.0700, 0.0076, -0.0068, 57.0, 0.0025),
    ]
    for name, z_root, y_root, length, rad, splay, curl, inw in fingers:
        n = 9
        pts, rads = [], []
        px, py, pz = cx - side * inw, y_root + sweep * 0.050, z_root
        pts.append((px, py, pz))
        rads.append(rad * 1.02 * hs)
        curl = curl + curl_add
        for k in range(1, n + 1):
            t = k / n
            th = math.radians(curl) * (t ** 1.35)
            ds = length * 0.94 / n
            px -= side * math.sin(th) * ds
            py -= math.cos(th) * ds
            pz += splay * (t ** 1.5) / n + 0.0020 * math.sin(math.pi * t) / n
            pts.append((px, py, pz))
            prof = 1.0 + 0.10 * math.exp(-((t - 0.36) / 0.10) ** 2) + 0.07 * math.exp(-((t - 0.70) / 0.10) ** 2) - 0.27 * t ** 1.8
            rads.append(max(0.0056, rad * prof * hs))
        d = np.array(pts[-1]) - np.array(pts[-2])
        d = d / (np.linalg.norm(d) or 1.0)
        for sc, fr in ((0.0030 * hs, 0.62), (0.0018 * hs, 0.34)):
            pts.append(tuple(np.array(pts[-1]) + d * sc))
            rads.append(rads[-1] * fr)
        vf0 = len(m.pos)
        tube(m, pts, rads, region, w, seg=6, cap=True, outward=(0.35 * -side, 0, 1),
             uv_fn=lambda t, a, vv=(0.22, 0.66): huv(a, vv[0] + (vv[1] - vv[0]) * t))
        m.tag(vf0, len(m.pos), name + suffix, 1.0)
    tpts = [(cx - side * 0.008, -0.1710, 0.0200), (cx - side * 0.016, -0.1790, 0.0330),
            (cx - side * 0.024, -0.1900, 0.0440), (cx - side * 0.030, -0.2030, 0.0500),
            (cx - side * 0.032, -0.2170, 0.0510), (cx - side * 0.030, -0.2290, 0.0475)]
    trad = [0.0140 * hs, 0.0132 * hs, 0.0122 * hs, 0.0110 * hs, 0.0096 * hs, 0.0066 * hs]
    vf0 = len(m.pos)
    tube(m, tpts, trad, region, w, seg=6, cap=True, outward=(0.35 * -side, 0, 1),
         uv_fn=lambda t, a: huv(a, 0.12 + 0.42 * t))
    m.tag(vf0, len(m.pos), 'thumb' + suffix, 1.0)


LEG_R = [(0.030, 0.071), (0.000, 0.075), (-0.060, 0.074), (-0.130, 0.070), (-0.200, 0.063),
         (-0.265, 0.056), (-0.310, 0.053), (-0.380, 0.052), (-0.470, 0.047), (-0.560, 0.041),
         (-0.650, 0.035), (-0.750, 0.029), (-0.840, 0.026), (-0.885, 0.025)]


def add_leg_p3(m, B, side, region='skin', y_top=0.030, y_bot=-0.885, off=0.0, rscale=1.0, seg=16, uv_fn=None):
    cx = side * B.leg_cx
    idx = []
    rows = [(y, r) for y, r in LEG_R if y_bot - 1e-6 <= y <= y_top + 1e-6]
    rows.sort(key=lambda t: t[0])
    for y, r in rows:
        rr = r * B.leg_r * rscale + off
        w = w_leg_y(y, side)
        ids = []
        for i in range(seg):
            u = i / seg
            a = 2 * math.pi * u
            sx, cz = _se(math.sin(a), 0.95), _se(math.cos(a), 0.96)
            p = (cx + rr * sx, y, -0.004 + rr * 0.96 * cz)
            tuv = uv_fn(u, 0.04 + 0.92 * ((y - y_bot) / max(1e-5, (y_top - y_bot)))) if uv_fn else uv(region, u, 0.04 + 0.92 * ((y - y_bot) / max(1e-5, (y_top - y_bot))))
            ids.append(m.add_vert(p, tuv, w))
        idx.append((y, rr, ids))
    for j in range(len(idx) - 1):
        lo, hi = idx[j][2], idx[j + 1][2]
        for i in range(seg):
            k = (i + 1) % seg
            m.add_quad(lo[i], lo[k], hi[k], hi[i])
    # top cap
    y, rr, ids = idx[-1]
    w = w_leg_y(y, side)
    c = m.add_vert((cx, y, -0.004), uv_fn(0.5, 0.95) if uv_fn else uv(region, 0.5, 0.95), w)
    for i in range(seg):
        k = (i + 1) % seg
        m.add_face(c, ids[k], ids[i])
    return idx


def add_foot_p3(m, B, side, region='shoe', cfg=None):
    """Rounded-toe foot/shoe built along z with a separate sole slab."""
    cfg = cfg or {}
    cx = side * B.leg_cx + cfg.get('dx', 0.0)
    wz = cfg.get('toe', 0.0)
    lv = cfg.get('len_scale', 1.0)
    wy = cfg.get('width', 1.0)
    w_foot = w_leg_y(-0.905, side)
    heel_y = cfg.get('heel_y', -0.895)
    sections = [
        (-0.086 * lv, cx, heel_y - 0.002, 0.033 * wy, 0.042 * wy),
        (-0.066 * lv, cx, heel_y - 0.006, 0.039 * wy, 0.049 * wy),
        (-0.030 * lv, cx, heel_y - 0.008, 0.042 * wy, 0.050 * wy),
        (0.016 * lv, cx, heel_y - 0.010, 0.043 * wy, 0.048 * wy),
        (0.062 * lv, cx, heel_y - 0.014, 0.043 * wy, 0.042 * wy),
        (0.104 * lv, cx, heel_y - 0.020, 0.040 * wy, 0.034 * wy),
        (0.138 * lv, cx, heel_y - 0.027, 0.032 * wy, 0.024 * wy),
        (0.160 * lv + wz, cx, heel_y - 0.032, 0.022 * wy, 0.016 * wy),
        (0.172 * lv + wz, cx, heel_y - 0.035, 0.010 * wy, 0.008 * wy),
    ]
    loft_z(m, sections, region, w_foot, seg=16, superellipse=0.86, cap_end=True,
           u0=0.08, u1=0.92, v0=0.06, v1=0.94)
    # sole slab: flat under the foot, hugging the upper outline
    sole = [
        (-0.088 * lv, cx, heel_y - 0.047, 0.031 * wy, 0.007),
        (-0.060 * lv, cx, heel_y - 0.049, 0.039 * wy, 0.007),
        (-0.020 * lv, cx, heel_y - 0.050, 0.042 * wy, 0.007),
        (0.030 * lv, cx, heel_y - 0.051, 0.043 * wy, 0.007),
        (0.080 * lv, cx, heel_y - 0.052, 0.042 * wy, 0.007),
        (0.125 * lv, cx, heel_y - 0.054, 0.038 * wy, 0.007),
        (0.156 * lv + wz, cx, heel_y - 0.055, 0.028 * wy, 0.006),
        (0.172 * lv + wz, cx, heel_y - 0.055, 0.012 * wy, 0.005),
    ]
    loft_z(m, sole, 'sole', w_foot, seg=16, superellipse=0.82, cap_end=True,
           u0=0.06, u1=0.94, v0=0.10, v1=0.90)


def shell_loft(m, B, rows, seg, region, uv_fn=None, spec=None, **kw):
    """Loft over torso shells. rows: list of (y, ox, of, ob)."""
    rings = []
    for (y, ox, of, ob) in rows:
        if spec is not None:
            base = _interp(spec, y)
            rings.append(_ring(y, base[0] + ox, base[1] + of, base[2] + ob, base[3],
                               w_skirt(y) if y < 0.16 else w_torso_y(y)))
        else:
            rings.append(_shell(B, y, ox, of, ob, w_torso_y(y) if y >= 0.16 else w_skirt(y)))
    return loft_fb(m, rings, seg, region, uv_fn=uv_fn, **kw)


# ===================================================================== face decal painter
def _mix(c1, c2, t):
    return tuple(int(round(c1[i] + (c2[i] - c1[i]) * t)) for i in range(3))


def _shade(c, k, add=None):
    r = tuple(int(max(0, min(255, c[i] * k + (add[i] if add else 0)))) for i in range(3))
    return r


def paint_face_decal(look, size=512, ss=3):
    Wp = size * ss
    sc = Wp / float(FACE_SPAN)
    skin = tuple(look['skin'])

    def P(x, y):
        return ((0.5 + x / FACE_SPAN) * Wp, (FACE_TOP - y) / FACE_SPAN * Wp)

    # --- base: soft-lit skin, warmer and lighter across the cheeks/forehead
    yy, xx = np.mgrid[0:Wp, 0:Wp].astype(np.float32)
    fx = (xx / Wp - 0.5) * FACE_SPAN
    fy = FACE_TOP - (yy / Wp) * FACE_SPAN
    base = np.array(skin, np.float32)[None, None, :] * np.ones((Wp, Wp, 1), np.float32)
    light = 1.0 + 0.055 * np.exp(-((fx / 0.075) ** 2)) * np.exp(-(((fy - 0.755) / 0.045) ** 2))
    light += 0.050 * np.exp(-(((np.abs(fx) - 0.045) / 0.030) ** 2)) * np.exp(-(((fy - 0.667) / 0.022) ** 2))
    light -= 0.075 * np.exp(-((fy - 0.595) / 0.022) ** 2)
    light -= 0.055 * (np.abs(fx) / 0.10) ** 2
    noise = (_vnoise(Wp, Wp, 71, 6.0) - 0.5) * 0.025 + (_vnoise(Wp, Wp, 72, 1.6) - 0.5) * 0.018
    base = base * ((light - 0.055) + noise)[..., None]
    img = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), 'RGB').convert('RGBA')

    def ell(d, x, y, rx, ry, col, a, rot=0.0):
        px, py = P(x, y)
        rxp, ryp = rx * sc, ry * sc
        if rot == 0.0:
            d.ellipse([px - rxp, py - ryp, px + rxp, py + ryp], fill=tuple(col) + (int(a),))
        else:
            pts = []
            cr, sr = math.cos(rot), math.sin(rot)
            for k in range(18):
                t = 2 * math.pi * k / 18
                ex, ey = rxp * math.cos(t), ryp * math.sin(t)
                pts.append((px + ex * cr - ey * sr, py + ex * sr + ey * cr))
            d.polygon(pts, fill=tuple(col) + (int(a),))

    def line(d, pts, col, a, w_m, cap=True):
        pp = [P(x, y) for x, y in pts]
        wd = max(1, int(round(w_m * sc)))
        d.line(pp, fill=tuple(col) + (int(a),), width=wd, joint='curve')
        if cap:
            for (qx, qy) in (pp[0], pp[-1]):
                d.ellipse([qx - wd / 2.0, qy - wd / 2.0, qx + wd / 2.0, qy + wd / 2.0], fill=tuple(col) + (int(a),))

    def poly(d, pts, col, a):
        d.polygon([P(x, y) for x, y in pts], fill=tuple(col) + (int(a),))

    def overlay(fn, blur_m=0.0012):
        nonlocal img
        layer = Image.new('RGBA', (Wp, Wp), (0, 0, 0, 0))
        fn(ImageDraw.Draw(layer))
        if blur_m > 0:
            layer = layer.filter(ImageFilter.GaussianBlur(blur_m * sc))
        img = Image.alpha_composite(img, layer)

    def overlay_sharp(fn):
        overlay(fn, 0.0)

    # --- cheeks, contour, jaw shading
    if look.get('blush'):
        bc, ba = look['blush']
        def blush(d):
            for s in (-1, 1):
                ell(d, s * 0.0455, 0.6640, 0.0235, 0.0145, bc, ba)
        overlay(blush, 0.0045)
    if look.get('contour'):
        cc, ca = look['contour']
        def contour(d):
            for s in (-1, 1):
                ell(d, s * 0.0560, 0.6540, 0.0110, 0.0210, cc, ca, rot=s * 0.42)
                ell(d, s * 0.0440, 0.6120, 0.0120, 0.0080, cc, int(ca * 0.55), rot=s * 0.3)
        overlay(contour, 0.0030)
    if look.get('jaw_line'):
        jc, ja = look['jaw_line']
        def jaw(d):
            for s in (-1, 1):
                line(d, [(s * 0.066, 0.634), (s * 0.052, 0.614), (s * 0.030, 0.600)], jc, ja, 0.0022)
        overlay(jaw, 0.0014)

    # --- eyes
    e = look['eye']
    ey = e.get('ey', 0.7035)
    ex0 = e.get('ex', 0.0315)
    a_eye = e.get('w', 0.0126)
    a_hi = e.get('h_up', 0.0049)
    a_lo = e.get('h_lo', 0.0034)
    hood = e.get('hood', 0.0)
    gx = e.get('gaze', 0.0)
    gy = e.get('gaze_y', 0.0)
    sclera = e.get('sclera', (240, 232, 222))
    i_dark, i_mid, i_light = e['iris']
    for sgn, exx in ((1.0, ex0), (-1.0, -ex0)):
        def upper(dx):
            t = dx / a_eye
            return ey + a_hi * max(0.0, 1.0 - t * t) ** 0.62 - hood * math.exp(-((t + 0.15) / 0.55) ** 2)

        def lower(dx):
            t = dx / a_eye
            return ey - a_lo * max(0.0, 1.0 - t * t) ** 0.78

        opening = []
        for k in range(15):
            dx = -a_eye * math.cos(math.pi * k / 14.0)
            opening.append((exx + sgn * dx, upper(dx)))
        for k in range(1, 14):
            dx = a_eye * math.cos(math.pi * k / 14.0)
            opening.append((exx + sgn * dx, lower(dx)))

        def eye_socket(d):
            ell(d, exx, ey + 0.0012, 0.0185, 0.0105, _shade(skin, 0.80), 70)
        overlay(eye_socket, 0.0032)

        def eye_fill(d):
            px, py = P(exx, ey)
            # soft socket shadow, sclera, iris, pupil, catchlights
            d.polygon([P(x, y) for x, y in opening], fill=tuple(sclera) + (255,))
        overlay_sharp(eye_fill)

        layer = Image.new('RGBA', (Wp, Wp), (0, 0, 0, 0))
        ld = ImageDraw.Draw(layer)
        ir = e.get('ir', 0.0058)
        ix, iy = exx + gx, ey + gy + 0.0004
        ell(ld, ix, iy, ir, ir, i_dark, 255)
        ell(ld, ix, iy, ir * 0.88, ir * 0.88, i_mid, 255)
        ell(ld, ix, iy - ir * 0.24, ir * 0.70, ir * 0.50, i_light, 215)
        ell(ld, ix, iy + ir * 0.42, ir * 0.80, ir * 0.36, _shade(i_dark, 1.25), 150)
        ell(ld, ix, iy, ir * 0.40, ir * 0.40, (8, 8, 10), 255)
        ell(ld, ix - ir * 0.36, iy + ir * 0.38, ir * 0.21, ir * 0.21, (255, 250, 240), 255)
        ell(ld, ix + ir * 0.32, iy - ir * 0.30, ir * 0.10, ir * 0.10, (255, 250, 240), 210)
        mask = Image.new('L', (Wp, Wp), 0)
        ImageDraw.Draw(mask).polygon([P(x, y) for x, y in opening], fill=255)
        layer.putalpha(Image.composite(layer.getchannel('A'), Image.new('L', (Wp, Wp), 0), mask))
        img = Image.alpha_composite(img, layer)

        li = look['liner']
        lcol = tuple(li['line'])
        th = li.get('thick', 0.0022)
        wing = li.get('wing', 0.0030)
        lift = li.get('lift', 0.0046)

        def eye_detail(d):
            pts_in = [(exx + sgn * dxx, upper(dxx) + 0.0002) for dxx in np.linspace(-a_eye * 0.96, 0.0, 8)]
            pts_out = [(exx + sgn * dxx, upper(dxx) + 0.0002) for dxx in np.linspace(0.0, a_eye * 0.97, 11)]
            line(d, pts_in, lcol, li.get('a', 250), th * 0.62)
            line(d, pts_out, lcol, li.get('a', 250), th)
            wx0, wy0 = exx + sgn * a_eye * 0.95, upper(a_eye * 0.95) + 0.0002
            line(d, [(wx0, wy0), (exx + sgn * (a_eye + wing), ey + lift)], lcol, 245, th * 0.74)
            if li.get('flick', 0.0) > 0:
                line(d, [(exx + sgn * (a_eye + wing * 0.95), ey + lift * 0.98),
                         (exx + sgn * (a_eye + wing * 0.95 + li['flick']), ey + lift + li['flick'] * 0.5)],
                     lcol, 235, th * 0.36)
            for dxx, ly2, lx2 in ((a_eye * 0.50, 0.0028, 0.0026), (a_eye * 0.78, 0.0034, 0.0030), (a_eye * 0.96, 0.0040, 0.0032)):
                ox, oy = exx + sgn * dxx, upper(dxx) + 0.0005
                line(d, [(ox, oy), (exx + sgn * (dxx + lx2), oy + ly2)], lcol, li.get('lash_a', 215), th * 0.34)
            crease = [(exx + sgn * dxx, upper(dxx) + 0.0018) for dxx in np.linspace(-a_eye * 0.86, a_eye * 0.92, 12)]
            line(d, crease, li.get('crease', _shade(skin, 0.70)), li.get('crease_a', 120), 0.0009)
            low = [(exx + sgn * dxx, lower(dxx) - 0.0003) for dxx in np.linspace(a_eye * 0.98, a_eye * 0.10, 10)]
            line(d, low, li.get('lower', lcol), li.get('lower_a', 130), 0.0008)
            ell(d, exx - sgn * a_eye * 0.90, ey - 0.0002, 0.0014, 0.0012, _shade(skin, 1.22), 150)
        overlay(eye_detail, 0.0)

    # --- brows
    b = look['brow']
    def brows(d):
        for sgn, inner, outer, arch, yb, tilt, th_b, col, al in b['sides']:
            xs = np.linspace(inner, outer, 9)
            top, bot = [], []
            for k, xx in enumerate(xs):
                t = k / 8.0
                x_abs = inner + (outer - inner) * t
                yc = yb + arch * math.sin(math.pi * (0.12 + 0.80 * t)) - tilt * t
                taper = 0.35 + 0.65 * math.sin(math.pi * min(1.0, 0.12 + 0.88 * t)) ** 0.55
                hw = th_b * 0.5 * taper
                top.append((sgn * x_abs, yc + hw))
                bot.append((sgn * x_abs, yc - hw))
            poly(d, top + bot[::-1], col, al)
    overlay(brows, 0.0010)

    # --- nose
    nsh = _shade(skin, 0.72)
    nhi = _shade(skin, 1.16)
    nw2 = look.get('nose_w', 1.0)
    def nose(d):
        for s in (-1, 1):
            line(d, [(s * 0.0046 * nw2, 0.7140), (s * 0.0072 * nw2, 0.6960), (s * 0.0098 * nw2, 0.6790), (s * 0.0118 * nw2, 0.6732)],
                 nsh, 90, 0.0030)
            ell(d, s * 0.0124 * nw2, 0.6742, 0.0022, 0.0028, nsh, 80)
        ell(d, 0.0004, 0.6705, 0.0112 * nw2, 0.0030, nsh, 105)
        ell(d, 0.0000, 0.6590, 0.0058, 0.0018, nsh, 52)
        ell(d, 0.0000, 0.6800, 0.0034, 0.0056, nhi, 105)
    overlay(nose, 0.0012)
    def nostrils(d):
        for s in (-1, 1):
            ell(d, s * 0.0074 * nw2, 0.6720, 0.0028 * nw2, 0.0016, _shade(skin, 0.34), 225)
    overlay(nostrils, 0.0004)
    if look.get('nose_ring'):
        rc, sx = look['nose_ring']
        def ring(d):
            cx_, cy_ = sx * 0.0138, 0.6712
            pts = [(cx_ + 0.0042 * math.cos(a), cy_ - 0.0046 + 0.0048 * math.sin(a)) for a in np.linspace(0.15, 2 * math.pi - 0.6, 12)]
            line(d, pts, rc, 240, 0.0014)
        overlay(ring, 0.0)

    # --- lips
    lp = look['lips']
    wl = lp['w']
    y0 = lp.get('y0', 0.6538)
    lift = lp.get('lift', 0.0018)
    up = lp.get('up', 0.0040)
    dip = lp.get('dip', 0.0010)
    lowh = lp.get('low', 0.0060)
    peak = lp.get('peak', 0.36)
    corner_y = y0 + lift
    smirk = lp.get('smirk', 0.0)

    def cy(t):
        return corner_y + smirk * (0.5 + 0.5 * t)

    def lip_pts():
        upper, lower = [], []
        n = 12
        for k in range(n + 1):
            t = -1.0 + 2.0 * k / n
            ax = abs(t)
            x = wl * t
            c_ = cy(t)
            yl = c_ + (y0 - c_) * ax
            ym = yl + up * max(0.0, 1.0 - ((ax - peak) / (1.0 - peak)) ** 2) ** 0.9 * (1.0 - ax ** 4) - dip * max(0.0, 1.0 - (ax / 0.16) ** 2)
            upper.append((x, ym))
        for k in range(n + 1):
            t = 1.0 - 2.0 * k / n
            ax = abs(t)
            x = wl * t
            c_ = cy(t)
            yl = c_ + (y0 - c_) * ax
            ym = yl - lowh * max(0.0, 1.0 - ax ** 2.2) ** 0.72
            lower.append((x, ym))
        return upper, lower

    up_pts, lo_pts = lip_pts()

    def lip_shadow(d):
        ell(d, 0.0006, y0 - lowh - 0.0022, wl * 0.52, 0.0020, _shade(skin, 0.72), 105)
        ell(d, 0.0000, y0 + up * 0.55, wl * 0.66, 0.0020, _shade(skin, 0.80), 58)
    overlay(lip_shadow, 0.0016)

    def lips(d):
        poly(d, up_pts + [(wl * t, cy(t) + (y0 - cy(t)) * abs(t)) for t in np.linspace(1.0, -1.0, 9)], lp['top'], 240)
        poly(d, lo_pts + [(wl * t, cy(t) + (y0 - cy(t)) * abs(t)) for t in np.linspace(-1.0, 1.0, 9)], lp['bot'], 238)
    overlay(lips, 0.0005)

    def lip_detail(d):
        line(d, [(-wl * 1.03, cy(-1.0) - 0.0002)] + [(wl * t, cy(t) + (y0 - cy(t)) * abs(t)) for t in np.linspace(-1.0, 1.0, 15)] + [(wl * 1.03, cy(1.0) - 0.0002)],
             lp['line'], 235, 0.0012)
        ell(d, 0.0000, y0 - lowh * 0.52, wl * 0.36, lowh * 0.22, lp['mid'], 95)
        ell(d, -wl * 0.04, y0 - lowh * 0.46, wl * 0.15, lowh * 0.10, _shade(lp['mid'], 1.18, (18, 12, 8)), 70)
        ell(d, 0.0000, y0 + up * 0.50, wl * 0.22, 0.0006, _shade(lp['top'], 1.22, (12, 8, 6)), 55)
        ell(d, wl * 1.02, cy(1.0) - 0.0002, 0.0015, 0.0013, _shade(skin, 0.46), 165)
        ell(d, -wl * 1.02, cy(-1.0) - 0.0002, 0.0013, 0.0011, _shade(skin, 0.46), 125)
    overlay(lip_detail, 0.0004)

    # --- optional chin dimple / freckles / beauty mark
    def chin(d):
        ell(d, 0.0000, 0.6330, 0.0085, 0.0022, nsh, 55)
    overlay(chin, 0.0022)
    if look.get('freckles'):
        fc, fa, seed = look['freckles']
        rng = np.random.RandomState(seed)
        def freck(d):
            for _ in range(26):
                fx_ = rng.uniform(0.018, 0.062) * (1 if rng.rand() > 0.5 else -1)
                fy_ = rng.uniform(0.668, 0.692)
                ell(d, fx_, fy_, rng.uniform(0.0009, 0.0017), rng.uniform(0.0008, 0.0014), fc, int(fa * rng.uniform(0.6, 1.0)))
        overlay(freck, 0.0003)
    if look.get('mark'):
        mx, my, mc = look['mark']
        def mark(d):
            ell(d, mx, my, 0.0012, 0.0012, mc, 205)
        overlay(mark, 0.0002)

    return img.convert('RGB').resize((size, size), Image.LANCZOS)


# ===================================================================== looks
JINX_LOOK = {
    'skin': (124, 78, 50),
    'eye': dict(ey=0.7035, ex=0.0318, w=0.0128, h_up=0.0046, h_lo=0.0034, hood=0.0004, gaze=-0.0008, gaze_y=0.0002,
                sclera=(240, 230, 214), iris=((26, 15, 8), (104, 62, 26), (162, 104, 44)), ir=0.0059),
    'liner': dict(line=(22, 13, 10), a=250, thick=0.0024, wing=0.0034, lift=0.0050, flick=0.0022,
                  crease=(88, 48, 30), crease_a=110, lower=(54, 30, 20), lower_a=130, lash_a=215),
    'brow': dict(sides=[
        (-1.0, 0.0118, 0.0565, 0.0042, 0.7238, -0.0016, 0.0056, (26, 15, 10), 236),
        (1.0, 0.0118, 0.0565, 0.0042, 0.7238, -0.0016, 0.0056, (26, 15, 10), 236)]),
    'nose_w': 1.14,
    'nose_ring': ((226, 178, 80), 1.0),
    'lips': dict(w=0.0238, y0=0.6536, lift=0.0030, up=0.0050, dip=0.0014, low=0.0078, peak=0.34,
                 top=(126, 44, 48), mid=(176, 74, 74), bot=(150, 56, 58), line=(50, 18, 18)),
    'blush': ((206, 104, 78), 62),
    'contour': ((88, 50, 30), 72),
    'jaw_line': (None, 0),
    'lash3d': None,
}
JINX_LOOK['jaw_line'] = ((84, 48, 30), 0)

# placeholder looks replaced below when Mercy/Nurse builders are appended
LOOKS = {'jinx': JINX_LOOK}


# ===================================================================== shared atlas helpers
def _skin_tex(rect, rgb, seed):
    x0, y0, x1, y1 = rect
    w, h = x1 - x0, y1 - y0
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    n = (_vnoise(h, w, seed, 12.0) - 0.5) * 0.03 + (_vnoise(h, w, seed + 1, 3.0) - 0.5) * 0.02
    light = 1.05 - 0.06 * (yy / float(h)) + 0.025 * np.cos((xx / float(w) - 0.5) * np.pi)
    return np.array(rgb, np.float32)[None, None, :] * light[..., None] * (1.0 + n[..., None])


def _leaf_tex(w, h, rgb, seed, vein=(150, 190, 92)):
    """Green leaf cloth: soft mottling, a centre midrib at u=0.5 and diagonal veins."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u = xx / float(w - 1)
    v = yy / float(h - 1)
    base = np.array(rgb, np.float32)[None, None, :] * np.ones((h, w, 1), np.float32)
    mott = (_vnoise(h, w, seed, 8.0) - 0.5) * 0.20 + (_vnoise(h, w, seed + 1, 2.2) - 0.5) * 0.06
    band = 0.10 * np.sin((u - 0.5) * math.pi * 2.0)
    base = base * (1.0 + mott + band)[..., None]
    # painted veins
    rib = np.exp(-((u - 0.5) / 0.035) ** 2) * (0.55 + 0.45 * np.sin(v * math.pi))
    veins = np.zeros_like(rib)
    for k in range(5):
        c = 0.14 + 0.19 * k
        d = (v - (c + np.abs(u - 0.5) * 0.55)) 
        veins = np.maximum(veins, np.exp(-(d / 0.018) ** 2))
    veins = veins * (0.35 + 0.65 * np.exp(-((u - 0.5) / 0.34) ** 2))
    vc = np.array(vein, np.float32)[None, None, :]
    mix = np.clip(0.42 * rib + 0.30 * veins, 0, 0.7)[..., None]
    base = base * (1.0 - mix) + vc * mix
    return base


def _weave_tex(w, h, c1, c2, seed):
    """Woven belt: basket-weave strips using diagonal checks plus warm noise."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u = xx / float(w)
    v = yy / float(h)
    band = 0.5 + 0.5 * np.sin((v * 10.0 + np.floor(u * 8.0) * 0.5) * math.pi * 2.0)
    check = ((np.floor(u * 12.0).astype(int) + np.floor(v * 6.0).astype(int)) % 2).astype(np.float32)
    wv = 0.65 * band + 0.35 * check
    n = (_vnoise(h, w, seed, 9.0) - 0.5) * 0.10
    a = np.array(c1, np.float32)[None, None, :]
    b = np.array(c2, np.float32)[None, None, :]
    return (a * (1.0 - wv[..., None] * 0.0) + b * wv[..., None]) * (1.0 + n[..., None])


def _put(arr, rect, tex):
    x0, y0, x1, y1 = rect
    tw, th = x1 - x0, y1 - y0
    t = np.clip(tex, 0, 255).astype(np.uint8)
    if t.shape[1] != tw or t.shape[0] != th:
        t = np.asarray(Image.fromarray(t).resize((tw, th), Image.LANCZOS))
    arr[y0:y1, x0:x1] = t


def _shell_u(u, v):
    return (u, 1.0 - v)


# ===================================================================== JUNGLE JINX
JINX_TORSO = [
    (0.070, 0.138, 0.094, 0.098, 0.000),
    (0.100, 0.132, 0.091, 0.095, 0.000),
    (0.135, 0.126, 0.088, 0.092, 0.001),
    (0.165, 0.124, 0.087, 0.090, 0.001),
    (0.215, 0.133, 0.093, 0.096, 0.002),
    (0.270, 0.144, 0.099, 0.101, 0.004),
    (0.320, 0.153, 0.108, 0.103, 0.006),
    (0.365, 0.158, 0.114, 0.103, 0.008),
    (0.410, 0.160, 0.104, 0.097, 0.004),
    (0.442, 0.174, 0.091, 0.089, 0.000),
    (0.466, 0.130, 0.079, 0.079, -0.004),
    (0.480, 0.090, 0.069, 0.069, -0.006),
    (0.493, 0.058, 0.063, 0.065, -0.008),
]
JINX_HEAD = [
    (0.594, 0.022, 0.036, 0.030, 0.046),
    (0.603, 0.035, 0.049, 0.041, 0.039),
    (0.616, 0.048, 0.063, 0.051, 0.028),
    (0.632, 0.061, 0.073, 0.063, 0.017),
    (0.650, 0.073, 0.082, 0.073, 0.009),
    (0.672, 0.081, 0.087, 0.082, 0.003),
    (0.696, 0.085, 0.089, 0.092, 0.001),
    (0.720, 0.0832, 0.085, 0.099, -0.002),
    (0.745, 0.080, 0.081, 0.101, -0.004),
    (0.775, 0.073, 0.073, 0.095, -0.006),
    (0.805, 0.059, 0.056, 0.081, -0.008),
    (0.827, 0.034, 0.034, 0.051, -0.008),
    (0.836, 0.009, 0.009, 0.012, -0.008),
]
JINX = Body(JINX_TORSO, JINX_HEAD, arm_cx=0.246, arm_r=1.02, leg_cx=0.108, leg_r=1.09,
            hand_cx=0.246, hand_s=1.05, face_push=(1.15, 1.0, 1.0), neck=(1.06, 1.06))
JINX._push = (1.15, 1.0, 1.0)

JINX_HAIRLINE = [(0, 0.760), (12, 0.764), (26, 0.762), (42, 0.750), (56, 0.730), (72, 0.710),
                 (92, 0.684), (118, 0.660), (146, 0.642), (180, 0.630)]
JINX_SKIRT = [
    (0.150, 0.138, 0.096, 0.098, 0.001),
    (0.100, 0.152, 0.101, 0.103, 0.000),
    (0.050, 0.167, 0.109, 0.111, 0.000),
    (0.000, 0.180, 0.117, 0.121, 0.000),
    (-0.060, 0.189, 0.123, 0.129, 0.000),
    (-0.130, 0.193, 0.127, 0.135, 0.000),
    (-0.200, 0.191, 0.125, 0.133, 0.000),
    (-0.280, 0.184, 0.119, 0.127, 0.000),
]


def _jinx_hairline_y(a_deg):
    a = abs((a_deg + 180.0) % 360.0 - 180.0)
    tab = JINX_HAIRLINE
    for i in range(len(tab) - 1):
        d0, y0 = tab[i]
        d1, y1 = tab[i + 1]
        if d0 <= a <= d1:
            t = (a - d0) / (d1 - d0)
            t = t * t * (3 - 2 * t)
            return y0 + (y1 - y0) * t
    return tab[-1][1]


def add_jinx_hair(m, B):
    """Scalp cap with a crisp hairline, crown curl clusters and hanging ringlets."""
    w = [(HEAD, 1.0)]
    seg = 26
    rows = []
    for j in range(10):
        t = j / 9.0
        row = []
        for i in range(seg):
            a_deg = 360.0 * i / seg
            yh = _jinx_hairline_y(a_deg)
            y = yh + (0.838 - yh) * (t ** 0.85)
            a = 2 * math.pi * i / seg
            off = 0.0075 * (1.0 - 0.55 * t) + 0.013 * math.sin(math.pi * min(1.0, t * 1.15)) * (0.72 + 0.28 * math.cos(3.0 * a + 0.6))
            p = B.head_surface(a, y, off)
            row.append(m.add_vert(p, uv('hair', 0.5 + 0.42 * math.sin(a), 0.12 + 0.72 * t), w))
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

    def curl(cx, cy, cz, axis, r0, r1, turns, tr, n_pts=8, phase=0.0):
        pts, rads = [], []
        ax = np.array(axis, float)
        ax = ax / np.linalg.norm(ax)
        a1 = np.array([1.0, 0.0, 0.0])
        if abs(ax[0]) > 0.8:
            a1 = np.array([0.0, 1.0, 0.0])
        u = np.cross(ax, a1); u /= np.linalg.norm(u)
        v = np.cross(ax, u)
        for k in range(n_pts):
            t = k / (n_pts - 1.0)
            ang = phase + turns * 2 * math.pi * t
            rad = r0 + (r1 - r0) * t
            p = np.array([cx, cy, cz]) + ax * ((t - 0.5) * r0 * 1.9) + (u * math.cos(ang) + v * math.sin(ang)) * rad
            pts.append(tuple(p))
            rads.append(tr * (1.0 - 0.38 * t))
        v0 = len(m.pos)
        tube(m, pts, rads, 'hair', w, seg=4, cap=True,
             uv_fn=lambda t, a: uv('hair', 0.2 + 0.6 * ((a + 1) % 1), 0.2 + 0.6 * t))
        return v0

    # crown clusters: rows of ringlets over the cap (top-down)
    k = 0
    crown = [
        (0.000, 0.862, -0.008, 0.024, 0.010, 0.0090, 1),       # top curl cluster
        (0.034, 0.850, -0.004, 0.022, 0.010, 0.0090, 1),
        (-0.034, 0.850, -0.004, 0.022, 0.010, 0.0090, -1),
        (0.000, 0.856, 0.034, 0.022, 0.010, 0.0088, 1),        # front lift
        (0.040, 0.838, 0.030, 0.022, 0.010, 0.0088, 1),
        (-0.040, 0.838, 0.030, 0.022, 0.010, 0.0088, -1),
        (0.000, 0.846, -0.042, 0.024, 0.010, 0.0090, 1),       # back crown
        (0.046, 0.832, -0.040, 0.022, 0.0095, 0.0088, 1),
        (-0.046, 0.832, -0.040, 0.022, 0.0095, 0.0088, -1),
        (0.066, 0.806, 0.000, 0.022, 0.0095, 0.0086, 1),       # sides
        (-0.066, 0.806, 0.000, 0.022, 0.0095, 0.0086, -1),
        (0.068, 0.792, -0.038, 0.022, 0.0095, 0.0084, 1),
        (-0.068, 0.792, -0.038, 0.022, 0.0095, 0.0084, -1),
        (0.000, 0.826, -0.074, 0.022, 0.0095, 0.0090, -1),
        (0.040, 0.814, -0.068, 0.021, 0.0095, 0.0086, 1),
        (-0.040, 0.814, -0.068, 0.021, 0.0095, 0.0086, -1),
    ]
    for (cx, cy, cz, r0, r1, tr, sgn) in crown:
        curl(cx, cy, cz, (sgn * 0.35, 1.0, 0.0), r0, r1, 1.35, tr, n_pts=8, phase=k * 0.7)
        k += 1
    # ringlets framing the face: temples to jaw, long corkscrews
    ringlets = [
        (0.074, 0.736, 0.034, 0.0125, 0.0100, 0.0084, 0.082, 0.046),
        (0.082, 0.704, 0.024, 0.0110, 0.0090, 0.0078, 0.089, 0.016),
        (0.080, 0.684, 0.024, 0.0105, 0.0086, 0.0076, 0.088, 0.012),
        (-0.074, 0.736, 0.034, 0.0125, 0.0100, 0.0084, -0.082, 0.046),
        (-0.082, 0.704, 0.024, 0.0110, 0.0090, 0.0078, -0.089, 0.016),
        (-0.080, 0.684, 0.024, 0.0105, 0.0086, 0.0076, -0.088, 0.012),
    ]
    for (cx, cy, cz, r0, r1, tr, ox, oz) in ringlets:
        curl(cx, cy, cz, (0.0, -1.0, 0.10), r0, r1, 1.45, tr, n_pts=8, phase=k * 0.5)
        k += 1
    # nape ringlets
    for sx, yy in ((0.030, 0.636), (-0.034, 0.640)):
        curl(sx, yy, -0.050, (0.1 * (1 if sx > 0 else -1), -1.0, -0.25), 0.012, 0.009, 1.1, 0.0070, n_pts=7, phase=k * 0.6)
        k += 1
    # temple-to-ear side curls (tuck behind the ears)
    for cx, cy, cz in ((0.083, 0.722, -0.014), (-0.083, 0.722, -0.014)):
        curl(cx, cy, cz, (0.15 * (1 if cx > 0 else -1), -1.0, 0.0), 0.012, 0.0095, 1.05, 0.0072, n_pts=7, phase=k * 0.4)
        k += 1


def add_jinx_body(m, B):
    # skin torso core (visible midriff? no: fitted top and belt cover waist; upper chest/shoulders show)
    rows = [(0.100, 0.003, 0.002, 0.002), (0.150, 0.002, 0.002, 0.002), (0.200, 0.003, 0.003, 0.003),
            (0.260, 0.004, 0.004, 0.004), (0.320, 0.004, 0.004, 0.004), (0.370, 0.004, 0.004, 0.004),
            (0.410, 0.003, 0.003, 0.003), (0.442, 0.002, 0.002, 0.002), (0.466, 0.001, 0.000, 0.000),
            (0.482, 0.000, 0.000, 0.000), (0.493, 0.000, 0.000, 0.000)]
    shell_loft(m, B, rows, 24, 'skin', cap_top=True)
    # shorts pelvis
    prows = [(0.035, 0.006, 0.006, 0.006), (0.065, 0.006, 0.006, 0.006), (0.095, 0.006, 0.006, 0.006),
             (0.125, 0.005, 0.005, 0.005), (0.150, 0.004, 0.004, 0.004)]
    shell_loft(m, B, prows, 24, 'denim')
    for side in (1, -1):
        # fitted shorts leg
        cx = side * B.leg_cx
        seg = 14
        idx = []
        for (y, off) in ((0.060, 0.006), (0.020, 0.006), (-0.040, 0.007), (-0.100, 0.008), (-0.148, 0.0085), (-0.162, 0.011)):
            w = w_leg_y(y, side)
            ids = []
            for i in range(seg):
                u = i / seg
                a = 2 * math.pi * u
                rr = _interp_leg(y) * B.leg_r + off
                ids.append(m.add_vert((cx + rr * _se(math.sin(a), 0.95), y, -0.004 + rr * 0.96 * _se(math.cos(a), 0.96)),
                                      uv('denim', u, 0.10 + 0.8 * ((0.060 - y) / 0.222)), w))
            idx.append((y, ids))
        for j in range(len(idx) - 1):
            lo, hi = idx[j][1], idx[j + 1][1]
            for i in range(seg):
                k = (i + 1) % seg
                m.add_quad(lo[i], lo[k], hi[k], hi[i])
        # hem trim tube
        y = -0.154
        rr = _interp_leg(y) * B.leg_r + 0.010
        pts = [(cx + rr * _se(math.sin(2 * math.pi * i / 18), 0.95), y, -0.004 + rr * 0.96 * _se(math.cos(2 * math.pi * i / 18), 0.96)) for i in range(18)]
        tube(m, pts, [0.0036] * 18, 'tank', w_leg_y(y, side), seg=5, closed=True, cap=False)


def _interp_leg(y):
    return _interp_any(LEG_R, y)[0]


def add_jinx_top(m, B):
    seg = 24
    # fitted top: waist to upper chest (full ring)
    rows = [(0.178, 0.0075, 0.0075, 0.0075), (0.196, 0.0065, 0.0065, 0.0065), (0.220, 0.0060, 0.0060, 0.0060),
            (0.250, 0.0062, 0.0062, 0.0062), (0.280, 0.0064, 0.0064, 0.0064), (0.308, 0.0070, 0.0075, 0.0065),
            (0.338, 0.0070, 0.0082, 0.0065), (0.368, 0.0068, 0.0080, 0.0062), (0.394, 0.0062, 0.0062, 0.0058)]
    idx = []
    n = len(rows)
    for j, (y, ox, of, ob) in enumerate(rows):
        ids = []
        r = _shell(B, y, ox, of, ob, w_torso_y(y))
        for i in range(seg):
            u = i / seg
            a = 2 * math.pi * u
            sa, ca = _se(math.sin(a), 0.92), _se(math.cos(a), 0.92)
            rz = r['rz'] if ca >= 0 else r['rzb']
            # shaped waist: pointed front hem
            yy = y - (0.020 * max(0.0, ca) ** 5 if j == 0 else 0.0)
            ids.append(m.add_vert((r['cx'] + r['rx'] * sa, yy, r['cz'] + rz * ca),
                                  uv('hoodie', u, 0.06 + 0.86 * (j / (n - 1.0))), r['w']))
        idx.append(ids)
    for j in range(n - 1):
        lo, hi = idx[j], idx[j + 1]
        for i in range(seg):
            k = (i + 1) % seg
            m.add_quad(lo[i], lo[k], hi[k], hi[i])

    # asymmetric one-shoulder strap over her left shoulder (diagonal neckline)
    strap_rows = [
        (0.394, -0.34, 3.62, 0.0064),
        (0.420, 0.02, 3.30, 0.0060),
        (0.444, 0.56, 3.00, 0.0056),
        (0.464, 1.02, 2.74, 0.0052),
        (0.478, 1.36, 2.42, 0.0046),
    ]
    sseg = 10
    sidx = []
    for j, (y, a0, a1, off) in enumerate(strap_rows):
        r = _shell(B, y, off, off, off, w_torso_y(y))
        ids = []
        for i in range(sseg + 1):
            u = i / sseg
            a = a0 + (a1 - a0) * u
            sa, ca = _se(math.sin(a), 0.92), _se(math.cos(a), 0.92)
            rz = r['rz'] if ca >= 0 else r['rzb']
            ids.append(m.add_vert((r['cx'] + r['rx'] * sa, y, r['cz'] + rz * ca),
                                  uv('hoodie', 0.10 + 0.55 * u, 0.25 + 0.65 * (j / (len(strap_rows) - 1.0))), r['w']))
        sidx.append(ids)
    for j in range(len(sidx) - 1):
        lo, hi = sidx[j], sidx[j + 1]
        for i in range(sseg):
            m.add_quad(lo[i], lo[i + 1], hi[i + 1], hi[i])

    # neckline piping along the diagonal edge (front-right rising to the left shoulder)
    def edge_pt(y, a, lift=0.004):
        return B.torso_point(y, a, lift)

    pipe = []
    for (y, a0, a1, off) in strap_rows:
        pipe.append(edge_pt(y, a0, off + 0.004))
    v0 = len(m.pos)
    tube(m, pipe, [0.0052] * len(pipe), 'rib', w_torso_y(0.42), seg=6, cap=True, outward=(0, 0.6, 1))
    # strap outer edge trim from shoulder round to back
    pipe2 = [edge_pt(y, a1, off + 0.004) for (y, a0, a1, off) in strap_rows]
    tube(m, pipe2, [0.0052] * len(pipe2), 'rib', w_torso_y(0.42), seg=6, cap=True, outward=(0, 0.6, -1))
    # armhole + neckline binding over the left shoulder
    ring_pts = [edge_pt(0.478, a, 0.0052) for a in np.linspace(1.36, 2.42, 7)]
    tube(m, ring_pts, [0.0050] * 7, 'rib', w_torso_y(0.47), seg=6, cap=True, outward=(0, 1, 0))
    # hem piping along the pointed front hem
    hem = []
    for i in range(seg + 1):
        a = 2 * math.pi * i / seg
        ca = _se(math.cos(a), 0.92)
        yy = 0.178 - 0.020 * max(0.0, ca) ** 5
        hem.append(B.torso_point(yy, a, 0.0072))
    tube(m, hem, [0.0042] * len(hem), 'rib', w_torso_y(0.178), seg=5, closed=False, cap=True, outward=(0, -1, 0.2))
    # side knot drape on her left hip (asymmetric wrap detail)
    kx, ky, kz = B.torso_point(0.170, 0.95, 0.014)
    ellipsoid_custom(m, (kx, ky, kz), (0.023, 0.016, 0.020), 'rib', w_torso_y(0.17), lat_seg=5, lon_seg=10,
                     uv_fn=lambda u, v: uv('rib', 0.2 + 0.5 * u, 0.2 + 0.5 * v))
    drape = []
    for j, (y, a, off, wd) in enumerate([(0.166, 0.95, 0.016, 0.020), (0.140, 0.88, 0.020, 0.030), (0.110, 0.80, 0.022, 0.036),
                                         (0.084, 0.74, 0.022, 0.028), (0.070, 0.72, 0.022, 0.010)]):
        p = B.torso_point(y, a, off)
        drape.append((p, wd))
    d0 = len(m.pos)
    dcols = 5
    dgrid = []
    for j, ((p, wd), a) in enumerate(zip(drape, [0.95, 0.88, 0.80, 0.74, 0.72])):
        row = []
        for i in range(dcols):
            u = i / (dcols - 1.0)
            ang = a + (u - 0.5) * wd / 0.14
            yv = p[1] + 0.012 * math.sin(u * math.pi) * (1.0 - j * 0.15)
            q = B.torso_point(yv, ang, 0.018 - 0.004 * j + 0.006 * math.sin(u * math.pi))
            row.append(m.add_vert(q, uv('hoodie', 0.15 + 0.3 * u, 0.15 + 0.7 * (j / 4.0)), w_skirt(yv)))
        dgrid.append(row)
    for j in range(len(dgrid) - 1):
        for i in range(dcols - 1):
            m.add_quad(dgrid[j][i], dgrid[j][i + 1], dgrid[j + 1][i + 1], dgrid[j + 1][i])
    # shoulder seam over left strap
    # (piping already frames the neckline)


def add_jinx_belt(m, B):
    seg = 26
    rows = [(0.146, 0.0145), (0.152, 0.0165), (0.160, 0.0170), (0.168, 0.0170), (0.176, 0.0165), (0.182, 0.0145)]
    idx = []
    n = len(rows)
    for j, (y, off) in enumerate(rows):
        r = _shell(B, y, off, off, off, w_skirt(y))
        ids = []
        for i in range(seg):
            u = i / seg
            a = 2 * math.pi * u
            sa, ca = _se(math.sin(a), 0.92), _se(math.cos(a), 0.92)
            rz = r['rz'] if ca >= 0 else r['rzb']
            ids.append(m.add_vert((r['cx'] + r['rx'] * sa, y, r['cz'] + rz * ca),
                                  uv('leather', u * 4.0, j / (n - 1.0)), r['w']))
        idx.append(ids)
    for j in range(n - 1):
        lo, hi = idx[j], idx[j + 1]
        for i in range(seg):
            k = (i + 1) % seg
            m.add_quad(lo[i], lo[k], hi[k], hi[i])
    # two raised braid strips (light weave) round the belt
    for yy, off in ((0.156, 0.0190), (0.172, 0.0190)):
        pts = [B.torso_point(yy, 2 * math.pi * i / 26, off) for i in range(27)]
        tube(m, pts, [0.0036] * 27, 'rib', w_skirt(yy), seg=5, cap=True)
    # buckle at front-left: brass ring + woven boss
    bx, by, bz = B.torso_point(0.164, 0.52, 0.019)
    ellipsoid_custom(m, (bx, by, bz), (0.019, 0.019, 0.007), 'metal', w_skirt(0.164), lat_seg=6, lon_seg=12,
                     uv_fn=lambda u, v: uv('metal', 0.1 + 0.3 * u, 0.2 + 0.6 * v))
    ellipsoid_custom(m, (bx, by, bz + 0.006), (0.010, 0.010, 0.005), 'leather', w_skirt(0.164), lat_seg=4, lon_seg=10,
                     uv_fn=lambda u, v: uv('leather', 0.2 + 0.4 * u, 0.2 + 0.6 * v))
    # hanging belt tail down her left hip
    tail = []
    tcols = 4
    tgrid = []
    for j, (y, a, off) in enumerate([(0.160, 0.80, 0.018), (0.132, 0.80, 0.020), (0.104, 0.79, 0.021),
                                     (0.080, 0.78, 0.020), (0.062, 0.77, 0.018)]):
        row = []
        for i in range(tcols):
            u = i / (tcols - 1.0)
            ang = a + (u - 0.5) * 0.26 * (1.0 - 0.25 * j / 4.0)
            q = B.torso_point(y, ang, off + 0.003 * math.sin(u * math.pi))
            row.append(m.add_vert(q, uv('leather', 0.2 + 0.5 * u, 0.1 + 0.8 * (j / 4.0)), w_skirt(y)))
        tgrid.append(row)
    for j in range(len(tgrid) - 1):
        for i in range(tcols - 1):
            m.add_quad(tgrid[j][i], tgrid[j][i + 1], tgrid[j + 1][i + 1], tgrid[j + 1][i])


def _skirt_at(B, y):
    return _interp_any(JINX_SKIRT, y)


def add_leaf(m, B, a_mid, half_a, y0, y1, off0, off_tip, bulge, region, rows=6, cols=4,
             wid=1.0, w=None, uv_rot=0.0, curl_back=0.0):
    """Broad shaped leaf panel: wide shoulders, softly curved body, pointed tip."""
    grid = []
    for j in range(rows):
        t = j / float(rows - 1)
        y = y0 + (y1 - y0) * t
        rx, rzf, rzb, cz = _skirt_at(B, y)
        # width profile: opens fast from the belt, holds, then tapers to a shaped tip
        wf = wid * (0.30 + 0.70 * min(1.0, t / 0.16)) * max(0.0, 1.0 - t ** 2.4) ** 0.78
        row = []
        for i in range(cols + 1):
            u = i / float(cols)
            s = (u - 0.5) * 2.0
            a = a_mid + s * half_a * wf
            off = off0 + (off_tip - off0) * t + bulge * math.sin(math.pi * min(1.0, t * 1.08)) * (1.0 - 0.45 * s * s)
            off += 0.0075 * math.sin(math.pi * t) * math.exp(-(s / 0.26) ** 2)   # midrib ridge
            off -= curl_back * (t ** 2) * (0.5 + 0.5 * abs(s))
            sa, ca = _se(math.sin(a), 0.92), _se(math.cos(a), 0.92)
            rz = rzf if ca >= 0 else rzb
            p = ((rx + off) * sa, y, cz + (rz + off) * ca)
            vv = t if uv_rot == 0.0 else (t if (a_mid % math.pi) < math.pi else 1.0 - t)
            row.append(m.add_vert(p, uv(region, 0.06 + 0.88 * u if uv_rot == 0.0 else 0.06 + 0.88 * (1.0 - u), 0.06 + 0.88 * vv),
                                  w if w is not None else w_skirt(y)))
        grid.append(row)
    for j in range(rows - 1):
        for i in range(cols):
            m.add_quad(grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i])
    # shaped tip
    yt = y1 + (y1 - y0) * 0.055
    rx, rzf, rzb, cz = _skirt_at(B, yt)
    sa, ca = _se(math.sin(a_mid), 0.92), _se(math.cos(a_mid), 0.92)
    rz = rzf if ca >= 0 else rzb
    tip = m.add_vert(((rx + off_tip - curl_back) * sa, yt, cz + (rz + off_tip - curl_back) * ca),
                     uv(region, 0.5, 0.99), w if w is not None else w_skirt(yt))
    last = grid[-1]
    for i in range(cols):
        m.add_face(tip, last[i], last[i + 1])
    return grid


def add_jinx_leaves(m, B):
    # Group A: top layer, eight broad bright leaves over the hips (short tips)
    n = 8
    for k in range(n):
        a = 2 * math.pi * (k + 0.5) / n + 0.10
        ln = 0.52 + 0.10 * math.sin(k * 1.9)
        add_leaf(m, B, a, 0.385, 0.140, -0.105 - 0.035 * ln, 0.008, 0.022, 0.022, 'hoodie',
                 rows=6, cols=4, wid=1.0)
    # Group B: middle layer, seven deeper-green leaves, longer tips
    n = 7
    for k in range(n):
        a = 2 * math.pi * k / n + 0.52
        ln = 0.60 + 0.09 * math.cos(k * 2.1)
        add_leaf(m, B, a, 0.365, 0.112, -0.185 - 0.045 * ln, 0.012, 0.030, 0.024, 'tank',
                 rows=6, cols=4, wid=1.0)
    # Group C: lower layer, five long leaves on the sides and back only
    for k, a_deg in enumerate((88, 136, 184, 232, 286)):
        a = math.radians(a_deg)
        ln = 0.62 + 0.10 * math.sin(k * 1.3 + 0.4)
        add_leaf(m, B, a, 0.335, 0.070, -0.245 - 0.050 * ln, 0.016, 0.034, 0.018, 'tank',
                 rows=7, cols=4, wid=1.0, curl_back=0.006)
    # Accent young leaves (light green) tucked over the belt at the front-left
    for a_deg, y1, hw in ((22, 0.010, 0.24), (-48, 0.035, 0.22), (60, 0.020, 0.22)):
        add_leaf(m, B, math.radians(a_deg), hw, 0.150, y1, 0.012, 0.026, 0.016, 'rib',
                 rows=5, cols=3, wid=0.92)


def add_jinx_neckbeads(m, B):
    v0 = len(m.pos)
    # strand across the upper chest: from her right collarbone, dipping to the sternum, up to her left
    pts = []
    for k in range(13):
        t = k / 12.0
        a = math.radians(-72 + 144 * t * (1.0 if True else -1.0))
        a = -a if False else a
        y = 0.446 - 0.088 * math.sin(math.pi * t) ** 1.1
        # front arc only: map t to angle from -1.0 rad (her right) to +1.0 rad (her left) around the front
        ang = math.radians(-64 + 128 * t)
        p = B.torso_point(y, ang, 0.014)
        pts.append(p)
    rr = [0.0108, 0.0118, 0.0104, 0.0122, 0.0108, 0.0138, 0.0108, 0.0122, 0.0104, 0.0118, 0.0108, 0.0118, 0.0104]
    for k, (p, r) in enumerate(zip(pts, rr)):
        mode = k % 3
        if mode == 0:
            ellipsoid_custom(m, p, (r, r, r), 'metal', w_torso_y(p[1]), lat_seg=5, lon_seg=8,
                             uv_fn=lambda u, v: uv('metal', 0.08 + 0.34 * u, 0.15 + 0.7 * v))
        elif mode == 1:
            ellipsoid_custom(m, p, (r, r, r), 'rib', w_torso_y(p[1]), lat_seg=5, lon_seg=8,
                             uv_fn=lambda u, v: uv('rib', 0.2 + 0.5 * u, 0.2 + 0.5 * v))
        else:
            ellipsoid_custom(m, p, (r, r, r), 'metal', w_torso_y(p[1]), lat_seg=5, lon_seg=8,
                             uv_fn=lambda u, v: uv_frame(0.25 + 0.5 * u, 0.2 + 0.6 * v))
    # pendant: large brass disc with jade centre, hanging below the strand
    pp = B.torso_point(0.338, 0.0, 0.016)
    ellipsoid_custom(m, pp, (0.0165, 0.0195, 0.0060), 'metal', w_torso_y(0.338), lat_seg=6, lon_seg=12,
                     uv_fn=lambda u, v: uv('metal', 0.08 + 0.34 * u, 0.15 + 0.7 * v))
    ellipsoid_custom(m, (pp[0], pp[1], pp[2] + 0.0050), (0.0085, 0.0105, 0.0040), 'rib', w_torso_y(0.338), lat_seg=5, lon_seg=10,
                     uv_fn=lambda u, v: uv('rib', 0.25 + 0.4 * u, 0.25 + 0.4 * v))
    m.tag(v0, len(m.pos), 'beads', 1.0)


def add_jinx_map(m, B):
    """Folded map on three helpers: centre panel on 'map', wings on mapFoldL/R pivots."""
    def panel_geom(x0, x1, region, rect, helper, cols=4, rows=4, lift=0.0, wav=0.0035, back=True):
        v0 = len(m.pos)
        w = [(TORSO, 1.0)]
        grid = []
        for j in range(rows + 1):
            vv = j / float(rows)
            y = 0.125 + 0.150 * vv
            row = []
            for i in range(cols + 1):
                uu = i / float(cols)
                x = x0 + (x1 - x0) * uu
                z = 0.300 + lift + wav * math.sin(uu * math.pi * 2.0 + 0.4 * vv) * 0.9
                row.append(m.add_vert((x, y, z), uv_rect(rect, uu, 1.0 - vv), w))
            grid.append(row)
        for j in range(rows):
            for i in range(cols):
                m.add_quad(grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i])
        if back:
            bg = []
            for j in range(rows + 1):
                vv = j / float(rows)
                y = 0.125 + 0.150 * vv
                row = []
                for i in range(cols + 1):
                    uu = i / float(cols)
                    x = x0 + (x1 - x0) * uu
                    z = 0.300 + lift - 0.0022 + wav * math.sin(uu * math.pi * 2.0 + 0.4 * vv) * 0.9
                    row.append(m.add_vert((x, y, z), uv('tank', 0.15 + 0.7 * uu, 0.15 + 0.7 * vv), w))
                bg.append(row)
            for j in range(rows):
                for i in range(cols):
                    m.add_quad(bg[j][i], bg[j + 1][i], bg[j + 1][i + 1], bg[j][i + 1])
        if helper:
            m.tag(v0, len(m.pos), helper, 1.0)

    panel_geom(-0.100, 0.100, 'frame', MAP_RECTS['centre'], 'map', cols=4, rows=4, lift=0.0)
    panel_geom(-0.188, -0.100, 'frame', MAP_RECTS['left'], 'mapFoldL', cols=4, rows=4, lift=0.0004)
    panel_geom(0.100, 0.188, 'frame', MAP_RECTS['right'], 'mapFoldR', cols=4, rows=4, lift=0.0004)
    # raised fold creases at the hinges so the folded map reads clearly
    for xx in (-0.100, 0.100):
        cv0 = len(m.pos)
        tube(m, [(xx, 0.127, 0.3022), (xx, 0.20, 0.3038), (xx, 0.273, 0.3022)], [0.0022, 0.0026, 0.0022],
             'rib', [(TORSO, 1.0)], seg=5, cap=True, outward=(0, 0, 1))
        m.tag(cv0, len(m.pos), 'map', 1.0)
    # one corner of the map dog-eared on the centre panel (readability accent)
    m.tag(len(m.pos) - 20, len(m.pos), 'map', 1.0) if False else None


def add_jinx_arm_gear(m, B, side):
    cx = side * B.arm_cx
    seg = 12
    # armlet: one clean leather band on the upper arm with a light trim, no stacked rings
    for (y0, y1, off, region, u_r) in ((0.262, 0.294, 0.0050, 'shoe', 0.20), (-0.098, -0.052, 0.0052, 'shoe', 0.25)):
        idx = []
        for j, y in enumerate((y0, y0 + 0.004, (y0 + y1) * 0.5, y1 - 0.004, y1)):
            rr = _arm_r_at(y, B) + off + (0.0015 if j in (1, 3) else 0.0)
            w = w_arm_pt(cx, y, side)
            ids = []
            for i in range(seg):
                u = i / seg
                a = 2 * math.pi * u
                ids.append(m.add_vert((cx + rr * _se(math.sin(a), 0.96), y, 0.004 + rr * 0.92 * _se(math.cos(a), 0.92)),
                                      uv(region, u * 2.0, u_r + 0.1 * (j / 4.0)), w))
            idx.append(ids)
        for j in range(len(idx) - 1):
            lo, hi = idx[j], idx[j + 1]
            for i in range(seg):
                k = (i + 1) % seg
                m.add_quad(lo[i], lo[k], hi[k], hi[i])
        # thin light edge piping top and bottom of the band
        for yy in (y0 + 0.002, y1 - 0.002):
            rr = _arm_r_at(yy, B) + off + 0.0025
            pts = [(cx + rr * _se(math.sin(2 * math.pi * i / 14), 0.96), yy, 0.004 + rr * 0.92 * _se(math.cos(2 * math.pi * i / 14), 0.92)) for i in range(14)]
            tube(m, pts, [0.0022] * 14, 'sole', w_arm_pt(cx, yy, side), seg=5, closed=True, cap=False)


def _arm_r_at(y, B):
    return 0.050 * B.arm_r * _interp(ARM_R, y)[0]


def add_jinx_legs(m, B, side):
    cx = side * B.leg_cx
    # skin leg from hip down into the boot
    add_leg_p3(m, B, side, 'skin', y_top=0.030, y_bot=-0.560)
    # boot shaft: mid-calf lace-up
    seg = 16
    rows = [(-0.500, 0.018), (-0.508, 0.015), (-0.530, 0.012), (-0.580, 0.012), (-0.650, 0.011),
            (-0.730, 0.010), (-0.800, 0.009), (-0.860, 0.009), (-0.900, 0.011)]
    idx = []
    for j, (y, off) in enumerate(rows):
        rr = _interp_leg(y) * B.leg_r + off
        w = w_leg_y(y, side)
        ids = []
        for i in range(seg):
            u = i / seg
            a = 2 * math.pi * u
            ids.append(m.add_vert((cx + rr * _se(math.sin(a), 0.95), y, -0.004 + rr * 0.96 * _se(math.cos(a), 0.96)),
                                  uv('shoe', u, 0.06 + 0.88 * (j / (len(rows) - 1.0))), w))
        idx.append(ids)
    for j in range(len(idx) - 1):
        lo, hi = idx[j], idx[j + 1]
        for i in range(seg):
            k = (i + 1) % seg
            m.add_quad(lo[i], lo[k], hi[k], hi[i])
    # folded cuff: green trim band at the top of the boot
    for (y, off, region, rr_) in ((-0.520, 0.0215, 'sole', 0.0034), (-0.540, 0.0185, 'shoe', 0.0072)):
        rr = _interp_leg(y) * B.leg_r + off
        pts = [(cx + rr * _se(math.sin(2 * math.pi * i / 18), 0.95), y, -0.004 + rr * 0.96 * _se(math.cos(2 * math.pi * i / 18), 0.96)) for i in range(18)]
        tube(m, pts, [rr_] * 18, region, w_leg_y(y, side), seg=5, closed=True, cap=False)
    # laces: crossed tan strips on the front of the shaft
    for k in range(4):
        y = -0.580 - 0.072 * k
        rr = _interp_leg(y) * B.leg_r + 0.017
        zf = -0.004 + rr * 0.96
        for s in (-1, 1):
            pts = [(cx + s * 0.015, y - 0.011, zf - 0.004), (cx, y, zf + 0.0010), (cx - s * 0.015, y + 0.011, zf - 0.004)]
            tube(m, pts, [0.0027, 0.0031, 0.0027], 'sole', w_leg_y(y, side), seg=5, cap=True, outward=(0, 0, 1))
    add_foot_p3(m, B, side, region='shoe', cfg=dict(toe=0.004, len_scale=1.02, width=1.02, heel_y=-0.892))


def build_jungle_jinx_p3(m, cfg):
    B = JINX
    add_head_p3(m, B, JINX_LOOK)
    add_jinx_hair(m, B)
    add_jinx_body(m, B)
    add_jinx_top(m, B)
    add_jinx_belt(m, B)
    add_jinx_leaves(m, B)
    for side in (1, -1):
        add_arm_p3(m, B, side, 'skin')
        add_jinx_arm_gear(m, B, side)
        add_hand_p3(m, side, cx=side * B.hand_cx, region='skin', hs=B.hand_s, curl_add=4.0)
        add_jinx_legs(m, B, side)
    add_jinx_neckbeads(m, B)
    add_jinx_map(m, B)


# ===================================================================== Jinx atlas
def _paint_jinx_map_cells(arr):
    """Parchment map in three atlas cells: centre panel + left wing + right wing."""
    def parchment(w, h, seed):
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        u = xx / float(w - 1); v = yy / float(h - 1)
        n = (_vnoise(h, w, seed, 7.0) - 0.5) * 0.10 + (_vnoise(h, w, seed + 1, 2.0) - 0.5) * 0.05
        edge = 0.86 + 0.14 * np.minimum(1.0, np.minimum(u, 1 - u) * 9.0) * np.minimum(1.0, np.minimum(v, 1 - v) * 9.0)
        rgb = np.array((232, 214, 168), np.float32)[None, None, :] * (1.0 + n)[..., None] * edge[..., None]
        img = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), 'RGB').convert('RGBA')
        return img

    def paint_cell(rect, kind, seed):
        x0, y0, x1, y1 = rect
        w, h = x1 - x0, y1 - y0
        img = parchment(w, h, seed)
        d = ImageDraw.Draw(img)
        sc = w / 256.0

        def _c(col, a):
            return tuple(col) if len(col) == 4 else tuple(col) + (int(a),)

        def E(cx, cy, rx, ry, col, a=255):
            d.ellipse([cx * sc - rx * sc, cy * sc - ry * sc, cx * sc + rx * sc, cy * sc + ry * sc], fill=_c(col, a))

        def L(pts, col, wd, a=255):
            d.line([(px * sc, py * sc) for px, py in pts], fill=_c(col, a), width=max(1, int(round(wd * sc))), joint='curve')

        def F(pts, col, a=255):
            d.polygon([(px * sc, py * sc) for px, py in pts], fill=_c(col, a))

        ink = (64, 44, 28)
        red = (176, 52, 38)
        grass = (86, 118, 54)
        blue = (72, 120, 140)
        # border ink frame
        d.rectangle([5 * sc, 5 * sc, w - 5 * sc, h - 5 * sc], outline=ink + (190,), width=max(2, int(3 * sc)))
        d.rectangle([11 * sc, 11 * sc, w - 11 * sc, h - 11 * sc], outline=ink + (110,), width=max(1, int(1 * sc)))
        if kind == 'centre':
            # compass rose (drawn sideways so the wrong-way arrow reads)
            cx, cy = 128, 62
            for k in range(8):
                ang = k * math.pi / 4.0
                r = 30 if k % 2 == 0 else 17
                dx, dy = math.sin(ang) * r, -math.cos(ang) * r
                px, py = -dy * 0.20, dx * 0.20
                F([(cx + dx, cy + dy), (cx + px, cy + py), (cx - dx * 0.26, cy - dy * 0.26), (cx - px, cy - py)],
                  ink if k % 2 == 0 else (150, 120, 86, 255))
            E(cx, cy, 7, 7, (232, 214, 168), 255)
            E(cx, cy, 4, 4, red, 255)
            # N letter mark above the rose (reads sideways like the arrow)
            L([(118, 20), (118, 34)], ink, 4)
            L([(118, 20), (128, 34)], ink, 4)
            L([(128, 20), (128, 34)], ink, 4)
            # river down the left, dotted trail crossing to a red X
            L([(44, 40), (58, 70), (48, 108), (70, 142), (66, 186), (86, 226)], blue, 5, 220)
            L([(44, 40), (58, 70), (48, 108), (70, 142), (66, 186), (86, 226)], (40, 84, 104), 1.4, 190)
            for k in range(9):
                E(150 + 9 * math.sin(k * 0.8), 92 + 14 * k, 2.6, 2.6, ink, 230)
            L([(148, 88), (158, 104), (166, 118), (182, 142), (196, 160)], ink, 2.6, 220)
            # the destination X
            L([(182, 172), (206, 196)], red, 6)
            L([(206, 172), (182, 196)], red, 6)
            # mountain chevrons + trees at the bottom
            for tx, ty in ((46, 196), (64, 210)):
                F([(tx, ty - 14), (tx - 9, ty + 5), (tx + 9, ty + 5)], grass)
                L([(tx, ty + 5), (tx, ty + 12)], (86, 62, 38), 3)
            F([(118, 210), (134, 236), (102, 236)], (120, 98, 70))
            F([(118, 214), (126, 226), (110, 226)], (232, 214, 168))
        elif kind == 'left':
            # upside-down region: river, trees, lake, dotted loop, red X at the far edge
            L([(40, 30), (58, 62), (50, 96), (72, 132), (60, 170), (78, 208)], blue, 5, 220)
            for k in range(4):
                tx, ty = 150 + 14 * math.sin(k * 1.7), 40 + 42 * k
                F([(tx, ty - 13), (tx - 8, ty + 5), (tx + 8, ty + 5)], grass)
                L([(tx, ty + 5), (tx, ty + 11)], (86, 62, 38), 3)
            for k in range(7):
                E(110 + 30 * math.sin(k * 0.7), 46 + 22 * k, 2.6, 2.6, ink, 230)
            L([(112, 44), (134, 64), (122, 96), (150, 120), (136, 160), (160, 190)], ink, 2.6, 220)
            F([(170, 186), (190, 212), (150, 212)], (120, 98, 70))
            L([(196, 208), (216, 232)], red, 6)
            L([(216, 208), (196, 232)], red, 6)
            # sea waves strip
            for k in range(3):
                L([(24, 180 + 14 * k), (40, 176 + 14 * k), (56, 180 + 14 * k), (72, 176 + 14 * k)], blue, 2.4, 200)
        else:
            # right wing: forest cluster, hills, a lake, dotted path and a red X near the fold
            for k in range(5):
                tx, ty = 60 + 34 * math.sin(k * 1.3 + 0.5), 38 + 40 * k
                F([(tx, ty - 14), (tx - 9, ty + 5), (tx + 9, ty + 5)], grass)
                L([(tx, ty + 5), (tx, ty + 12)], (86, 62, 38), 3)
            for k in range(4):
                E(176 + 10 * math.sin(k), 30 + 8 * k, 12, 5, (150, 170, 150), 190)
                E(176 + 10 * math.sin(k), 30 + 8 * k, 12, 5, None) if False else None
            E(190, 132, 26, 17, blue, 230)
            E(190, 132, 20, 12, (108, 158, 176), 230)
            L([(26, 60), (48, 84), (40, 118), (66, 146), (56, 184), (84, 210)], ink, 2.6, 220)
            for k in range(7):
                E(44 + 8 * math.sin(k * 0.9), 66 + 22 * k, 2.6, 2.6, ink, 230)
            L([(40, 196), (60, 220)], red, 6)
            L([(60, 196), (40, 220)], red, 6)
            F([(110, 206), (126, 232), (94, 232)], (120, 98, 70))
            F([(110, 210), (118, 222), (102, 222)], (232, 214, 168))
        _put(arr, rect, np.asarray(img.convert('RGB')))

    paint_cell(MAP_RECTS['centre'], 'centre', 811)
    paint_cell(MAP_RECTS['left'], 'left', 812)
    paint_cell(MAP_RECTS['right'], 'right', 813)


def paint_jinx_atlas(base, normal, defn=None):
    arr = np.array(base).copy()
    _put(arr, REGIONS['hoodie'], _leaf_tex(256, 256, (58, 138, 60), 501, vein=(158, 196, 88)))
    _put(arr, REGIONS['tank'], _leaf_tex(256, 256, (30, 86, 46), 503, vein=(74, 128, 66)))
    _put(arr, REGIONS['rib'], _cloth(256, 64, (150, 176, 82), 505, twill=10.0, strength=0.06, sweep=0.04))
    _put(arr, REGIONS['denim'], _cloth(256, 256, (86, 72, 44), 507, twill=7.0, strength=0.055, sweep=0.03))
    _put(arr, REGIONS['leather'], _weave_tex(256, 192, (104, 62, 32), (176, 128, 66), 509))
    _put(arr, REGIONS['shoe'], _cloth(256, 128, (84, 50, 28), 511, twill=0.0, sweep=0.12))
    _put(arr, REGIONS['sole'], _cloth(256, 64, (88, 62, 42), 513, twill=0.0, tread=0.05))
    _put(arr, REGIONS['skin'], _skin_tex(REGIONS['skin'], JINX_LOOK['skin'], 515))
    # hair: deep brown with warm curl highlights
    hair = _cloth(256, 256, (32, 19, 12), 517, twill=0.0, sweep=0.10)
    yy, xx = np.mgrid[0:256, 0:256].astype(np.float32)
    strand = 0.5 + 0.5 * np.sin(xx * (2 * math.pi / 9.0) + 4.0 * np.sin(yy * 0.035))
    hair = hair * (0.90 + 0.24 * strand[..., None]) + np.array((44, 22, 10), np.float32)[None, None, :] * (0.22 * strand[..., None] ** 2)
    _put(arr, REGIONS['hair'], hair)
    # brows sub-rect (bottom-left of hair cell): near-black lash ink for 3D lash strips
    bx0, by0, bx1, by1 = BROW_RECT
    arr[by0:by1, bx0:bx1] = (22, 14, 11)
    # metal: brass; frame sub-rect: ivory bone
    _put(arr, REGIONS['metal'], _cloth(256, 64, (186, 148, 72), 519, twill=0.0, sweep=0.06))
    fr = (FRAME_RECT[0] - REGIONS['metal'][0], FRAME_RECT[1] - REGIONS['metal'][1],
          FRAME_RECT[2] - REGIONS['metal'][0], FRAME_RECT[3] - REGIONS['metal'][1])
    arr[REGIONS['metal'][1] + fr[1]:REGIONS['metal'][1] + fr[3], REGIONS['metal'][0] + fr[0]:REGIONS['metal'][0] + fr[2]] = (232, 220, 190)
    # eyes sub-rect: lip colour (unused by geometry but kept coherent)
    _put(arr, REGIONS['eyes'], np.full((64, 64, 3), JINX_LOOK['lips']['mid'], np.float32))
    _paint_jinx_map_cells(arr)
    face = np.asarray(paint_face_decal(JINX_LOOK, 512, 3)).astype(np.float32)
    _put(arr, FACE_RECT, face)
    for name in ('hoodie', 'denim', 'leather', 'shoe', 'sole', 'rib', 'metal', 'tank', 'skin'):
        rx0, ry0, rx1, ry1 = REGIONS[name]
        if rx0 >= 4:
            arr[ry0:ry1, rx0 - 4:rx0] = arr[ry0:ry1, rx0:rx0 + 4]
    narr = np.array(normal).copy()
    narr[0:512, 0:512] = (128, 128, 255)
    return Image.fromarray(arr), Image.fromarray(narr)


PHASE3_BUILDERS = {
    'jungle-jinx': lambda m, cfg: build_jungle_jinx_p3(m, cfg),
}
PHASE3_PAINTERS = {
    'jungle-jinx': paint_jinx_atlas,
}
PHASE3_SOURCES = {
    'jungle-jinx': 'OUCH Phase 03 Jungle Jinx rebuild: custom Phase 03 anatomy, layered leaf skirt, woven belt and fold map on the OUCH 11-body rig plus helper bones',
}

# === END PART1 ===
