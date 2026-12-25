"""Phase 05 — shared PS2-era art pass for the remaining OUCH flyers.

Everything here is original procedural geometry on the existing eleven-bone
rig.  The module provides four reusable passes:

  * apply_ps2_profile()  — natural chest/waist/hip and limb taper variation
  * add_ps2_hand()       — continuous wrist/palm/fingers with buried roots
  * ps2_hair_finish()    — rooted sideburns, nape closure and style touch-ups
  * add_ps2_gear()       — clearance-aware armour plates for bulky flyers
  * add_bonehead_p5()    — extra ribs, joint collars and jaw hinge hardware

No collision, save, price or ownership data lives in this file.
"""
import numpy as np

from hero_mesh import (
    PELVIS, TORSO, HEAD, ARM_UL, ARM_LL, ARM_UR, ARM_LR,
    THIGH_L, SHIN_L, THIGH_R, SHIN_R, blend,
)
from hero_v2_parts import (
    loft, ellipsoid_custom, tube, panel, box, disc, ring_tube,
    w_torso_y, w_leg_y, w_arm_y, w_shoulder, w_neck_y,
)

# ---------------------------------------------------------------- body shape
# Per-flyer silhouette offsets.  Values are fractions of the local cross
# section: positive widens, negative slims.  They are applied before helper
# bones are bound, so bone pivots and gameplay collisions never move.
PS2_PROFILE = {
    'nine-to-five':         dict(chest=-0.025, waist=-0.055, hip=-0.025, arm=-0.050, forearm=-0.035, thigh=-0.045, calf=-0.025),
    'vacation-disaster':    dict(chest=0.025,  waist=0.090,  hip=0.070,  arm=0.025,  forearm=0.020,  thigh=0.025,  calf=0.015),
    'castaway':             dict(chest=0.020,  waist=-0.015, hip=0.000,  arm=0.055,  forearm=0.030,  thigh=0.030,  calf=0.010),
    'crash-nurse':          dict(chest=0.005,  waist=-0.055, hip=0.045,  arm=-0.030, forearm=-0.020, thigh=0.025,  calf=0.025),
    'dusty-drifter':        dict(chest=0.060,  waist=0.040,  hip=0.025,  arm=0.060,  forearm=0.050,  thigh=0.040,  calf=0.035),
    'jack-crash':           dict(chest=-0.010, waist=-0.045, hip=-0.025, arm=-0.045, forearm=-0.035, thigh=-0.045, calf=-0.030),
    'captain-catastrophe':  dict(chest=0.060,  waist=0.035,  hip=0.025,  arm=0.065,  forearm=0.050,  thigh=0.035,  calf=0.035),
    'viper-vale':           dict(chest=0.035,  waist=-0.045, hip=0.010,  arm=0.005,  forearm=-0.015, thigh=0.035,  calf=0.045),
    'jungle-jinx':          dict(chest=-0.020, waist=0.025,  hip=0.055,  arm=-0.015, forearm=-0.015, thigh=0.050,  calf=0.035),
    'emerald-ace':          dict(chest=0.035,  waist=-0.035, hip=-0.010, arm=0.020,  forearm=0.030,  thigh=0.035,  calf=0.035),
    'midnight-mercy':       dict(chest=0.020,  waist=-0.055, hip=0.055,  arm=-0.010, forearm=-0.010, thigh=0.030,  calf=0.025),
    'riot-rex':             dict(chest=0.035,  waist=-0.035, hip=-0.010, arm=0.025,  forearm=0.025,  thigh=0.005,  calf=0.005),
    'throttle':             dict(chest=0.045,  waist=0.025,  hip=0.025,  arm=0.060,  forearm=0.055,  thigh=0.035,  calf=0.035),
    'chrome-reaper':        dict(chest=0.050,  waist=0.025,  hip=0.020,  arm=0.055,  forearm=0.055,  thigh=0.035,  calf=0.035),
    'marisol-vega':         dict(chest=0.000,  waist=0.000,  hip=0.000,  arm=0.000,  forearm=0.000,  thigh=0.000,  calf=0.000),
    'vesper-hex':           dict(chest=0.000,  waist=0.000,  hip=0.000,  arm=0.000,  forearm=0.000,  thigh=0.000,  calf=0.000),
    'simone-sparks':        dict(chest=0.000,  waist=0.000,  hip=0.000,  arm=0.000,  forearm=0.000,  thigh=0.000,  calf=0.000),
}


def _bump(y, center, width):
    return float(np.exp(-((y - center) / width) ** 2))


def apply_ps2_profile(mesh, char):
    """Shape chest, waist, hips and limb taper with smooth weight masks."""
    p = PS2_PROFILE.get(char)
    if not p:
        return
    for i, pos in enumerate(mesh.pos):
        x, y, z = float(pos[0]), float(pos[1]), float(pos[2])
        js = mesh.joints[i]
        ws = mesh.weights[i]
        w = {}
        for j, wt in zip(js, ws):
            if wt > 1e-5:
                w[int(j)] = w.get(int(j), 0.0) + float(wt)
        # torso and pelvis: chest, waist and hip shaping
        wtorso = w.get(PELVIS, 0.0) + w.get(TORSO, 0.0)
        if wtorso >= 0.50 and -0.18 <= y <= 0.50:
            f = 1.0 + p['chest'] * _bump(y, 0.350, 0.105) \
                    + p['waist'] * _bump(y, 0.105, 0.080) \
                    + p['hip'] * _bump(y, -0.060, 0.085)
            x *= f
            z *= 1.0 + (f - 1.0) * 0.82
        # arms: radial taper around each arm axis, keeping shoulder seams exact
        for side, upper, lower in ((1, ARM_UL, ARM_LL), (-1, ARM_UR, ARM_LR)):
            warm = w.get(upper, 0.0) + w.get(lower, 0.0)
            if warm >= 0.55 and -0.135 <= y <= 0.470:
                fade = max(0.0, min(1.0, (0.470 - y) / 0.120))
                f = 1.0 + fade * (p['arm'] * _bump(y, 0.300, 0.125)
                                  + p['forearm'] * _bump(y, 0.020, 0.095))
                cx = side * 0.250
                x = cx + (x - cx) * f
                z *= f
        # legs: thigh and calf taper around each leg axis
        for side, thigh, shin in ((1, THIGH_L, SHIN_L), (-1, THIGH_R, SHIN_R)):
            wleg = w.get(thigh, 0.0) + w.get(shin, 0.0)
            if wleg >= 0.55 and -0.940 <= y <= -0.045:
                fade = max(0.0, min(1.0, (-0.045 - y) / 0.090))
                f = 1.0 + fade * (p['thigh'] * _bump(y, -0.285, 0.150)
                                  + p['calf'] * _bump(y, -0.620, 0.115))
                cx = side * 0.104
                x = cx + (x - cx) * f
                z *= f
        mesh.pos[i] = (x, y, z)


# ---------------------------------------------------------------- PS2 hand
FINGER_ORDER = ('index', 'middle', 'ring', 'little')


def _round_tail(pts, rads, scale=1.0, f1=0.64, f2=0.26, s1=0.0042, s2=0.0070):
    pts = [np.array(p, dtype=float) for p in pts]
    rads = list(rads)
    d = pts[-1] - pts[-2]
    dl = float(np.sqrt(np.dot(d, d))) or 1.0
    d = d / dl
    for step, fr in ((s1, f1), (s2, f2)):
        pts.append(pts[-1] + d * step * scale)
        rads.append(max(0.0016 * scale, rads[-1] * fr))
    return [(float(q[0]), float(q[1]), float(q[2])) for q in pts], rads


def add_ps2_hand(mesh, side, pose='relaxed', scale=1.0, region='skin', uvfn=None,
                 helpers=True, top_y=-0.090, tags=True):
    """Continuous wrist-to-palm hand, rooted fingers, rounded tips and thumb.

    The palm and wrist are one closed loft that starts inside the sleeve.  Each
    finger starts inside the palm mass rather than beside it, so no flat cap or
    stick joint can open at the knuckles.  Finger spans are tagged to their
    individual helper bones, and the palm span is recorded for the wrist blend.
    """
    if uvfn is None:
        def uvfn(u, v):
            return (float(u), float(v))
    bone = ARM_LL if side > 0 else ARM_LR
    w = [(bone, 1.0)]
    suffix = 'L' if side > 0 else 'R'
    cx = side * 0.247
    v_start = len(mesh.pos)

    # continuous wrist -> palm -> rounded knuckle close
    hand_rings = [
        {'y': top_y,          'cx': cx + side * 0.002, 'rx': 0.0328 * scale, 'rz': 0.0338 * scale, 'w': w},
        {'y': -0.112,         'cx': cx + side * 0.001, 'rx': 0.0318 * scale, 'rz': 0.0330 * scale, 'w': w},
        {'y': -0.138,         'cx': cx,                'rx': 0.0295 * scale, 'rz': 0.0334 * scale, 'w': w},
        {'y': -0.153,         'cx': cx,                'rx': 0.0288 * scale, 'rz': 0.0364 * scale, 'w': w},
        {'y': -0.166,         'cx': cx - side * 0.001, 'rx': 0.0280 * scale, 'rz': 0.0404 * scale, 'w': w},
        {'y': -0.186,         'cx': cx + side * 0.001, 'rx': 0.0288 * scale, 'rz': 0.0452 * scale, 'w': w},
        {'y': -0.210,         'cx': cx + side * 0.002, 'rx': 0.0258 * scale, 'rz': 0.0476 * scale, 'w': w},
        {'y': -0.226,         'cx': cx + side * 0.003, 'rx': 0.0240 * scale, 'rz': 0.0478 * scale, 'w': w},
        {'y': -0.238,         'cx': cx + side * 0.004, 'rx': 0.0222 * scale, 'rz': 0.0462 * scale, 'w': w},
        {'y': -0.246,         'cx': cx + side * 0.005, 'rx': 0.0192 * scale, 'rz': 0.0415 * scale, 'w': w},
        {'y': -0.251,         'cx': cx + side * 0.006, 'rx': 0.0158 * scale, 'rz': 0.0342 * scale, 'w': w},
        {'y': -0.255,         'cx': cx + side * 0.007, 'rx': 0.0098 * scale, 'rz': 0.0244 * scale, 'w': w},
        {'y': -0.258,         'cx': cx + side * 0.008, 'rx': 0.0040 * scale, 'rz': 0.0108 * scale, 'w': w},
    ]
    loft(mesh, hand_rings, 12, region, weights=None, cap_bottom=True, cap_top=True,
         uv_fn=lambda u, v, r, i: uvfn(u, 0.08 + 0.56 * v), superellipse=0.82)
    # thenar volume at the thumb base, fully inside the palm silhouette
    ellipsoid_custom(mesh, (cx - side * 0.016 * scale, -0.192 * scale, 0.022 * scale),
                     (0.0125 * scale, 0.0220 * scale, 0.0165 * scale), region, w,
                     lat_seg=5, lon_seg=8, uv_fn=lambda u, v: uvfn(u, 0.46 + 0.22 * v))

    def emit_finger(pts, rads, name, seg=6, tip=True, uv_v=(0.26, 0.70)):
        if tip:
            pts, rads = _round_tail(pts, rads, scale)
        v0 = len(mesh.pos)
        tube(mesh, pts, rads, region, w, seg=seg, cap=True, outward=(0, 0, 1),
             uv_fn=lambda t, a: uvfn(a, uv_v[0] + (uv_v[1] - uv_v[0]) * t))
        if helpers and tags and name:
            mesh.tag(v0, len(mesh.pos), name + suffix, 1.0)

    if pose in ('relaxed', 'cast', 'none'):
        fingers = [
            (0.0370, -0.218, 0.097, 0.0085, 'index', 0.006, 0.019),
            (0.0180, -0.219, 0.107, 0.0089, 'middle', 0.002, 0.025),
            (-0.0010, -0.218, 0.101, 0.0083, 'ring', -0.002, 0.026),
            (-0.0195, -0.215, 0.083, 0.0075, 'little', -0.008, 0.024),
        ]
        for z0, root_y, length, rad, name, splay, curl in fingers:
            pts, rads = [], []
            for k in range(8):
                t = k / 7.0
                x = cx - side * (0.0010 + 0.006 * t + curl * t * t) * scale
                y = root_y - (length * 0.90 * t - 0.010 * t * t) * scale
                z = (z0 + splay * t * t) * scale
                pts.append((x, y, z))
                prof = 0.80 + 0.30 * np.sin(np.pi * min(1.0, t * 2.0)) - 0.14 * t * t
                rads.append(max(0.0050 * scale, rad * scale * prof))
            emit_finger(pts, rads, name)
        thumb = [
            (cx - side * 0.002 * scale, -0.170 * scale, 0.010 * scale),
            (cx - side * 0.011 * scale, -0.181 * scale, 0.023 * scale),
            (cx - side * 0.022 * scale, -0.196 * scale, 0.039 * scale),
            (cx - side * 0.030 * scale, -0.214 * scale, 0.050 * scale),
            (cx - side * 0.029 * scale, -0.234 * scale, 0.051 * scale),
            (cx - side * 0.023 * scale, -0.250 * scale, 0.047 * scale),
        ]
        emit_finger(thumb, [0.0125 * scale, 0.0138 * scale, 0.0132 * scale,
                            0.0116 * scale, 0.0098 * scale, 0.0068 * scale], 'thumb', seg=6)
    elif pose == 'grip':
        # fingers stacked over a vertical grip (rapier, handle, strap)
        for i, (yy, name) in enumerate(zip((-0.198, -0.217, -0.236, -0.254), FINGER_ORDER)):
            rad = 0.0114 - 0.0007 * i
            pts = [
                (cx - side * 0.003 * scale, yy * scale, 0.014 * scale),
                (cx - side * 0.005 * scale, yy * scale, 0.032 * scale),
                (cx + side * 0.022 * scale, yy * scale, 0.046 * scale),
                (cx + side * 0.034 * scale, yy * scale, 0.061 * scale),
                (cx + side * 0.024 * scale, yy * scale, 0.074 * scale),
                (cx + side * 0.002 * scale, yy * scale, 0.069 * scale),
            ]
            emit_finger(pts, [rad * f for f in (0.82, 0.98, 1.02, 0.98, 0.90, 0.74)],
                        name, uv_v=(0.24, 0.56))
        thumb = [
            (cx - side * 0.004 * scale, -0.176 * scale, 0.018 * scale),
            (cx - side * 0.013 * scale, -0.180 * scale, 0.040 * scale),
            (cx + side * 0.001 * scale, -0.184 * scale, 0.062 * scale),
            (cx + side * 0.024 * scale, -0.185 * scale, 0.076 * scale),
            (cx + side * 0.038 * scale, -0.198 * scale, 0.068 * scale),
        ]
        emit_finger(thumb, [0.0110 * scale, 0.0128 * scale, 0.0122 * scale,
                            0.0108 * scale, 0.0080 * scale], 'thumb', seg=6,
                    uv_v=(0.12, 0.42))
    else:
        # prop poses keep the established contact points but root every finger
        # inside the palm and round every tip
        if pose == 'briefcase':
            specs = [((-0.030, -0.010, 0.011, 0.031)[i], (0.024, 0.050, 0.050, 0.026, 0.008),
                      0.0125 if i in (1, 2) else 0.0115) for i in range(4)]
            for i, (dx, ys, r) in enumerate(specs):
                x = cx + dx * scale
                pts = [(x, -0.214 * scale, 0.016 * scale)] + \
                      [(x, y * scale, z * scale) for y, z in zip(ys[:-1], (0.024, 0.050, 0.050, 0.026))] + \
                      [(x, -0.252 * scale, 0.010 * scale)]
                emit_finger(pts, [r * scale * f for f in (0.80, 0.95, 1.00, 0.94, 0.84, 0.64)],
                            FINGER_ORDER[i], uv_v=(0.26, 0.66))
            thumb = [(cx + 0.012 * scale, -0.186 * scale, 0.012 * scale),
                     (cx + 0.030 * scale, -0.192 * scale, 0.024 * scale),
                     (cx + 0.048 * scale, -0.214 * scale, 0.044 * scale),
                     (cx + 0.046 * scale, -0.238 * scale, 0.050 * scale),
                     (cx + 0.034 * scale, -0.250 * scale, 0.038 * scale)]
            emit_finger(thumb, [0.0120 * scale, 0.0140 * scale, 0.0134 * scale,
                                0.0118 * scale, 0.0090 * scale], 'thumb', uv_v=(0.12, 0.44))
        elif pose == 'camera':
            for i, dx in enumerate((-0.030, -0.010, 0.011, 0.031)):
                x = cx + dx * scale
                r = 0.0120 if i in (1, 2) else 0.0108
                pts = [(x, -0.214 * scale, 0.018 * scale),
                       (x, -0.224 * scale, 0.032 * scale), (x, -0.240 * scale, 0.058 * scale),
                       (x, -0.258 * scale, 0.062 * scale), (x, -0.270 * scale, 0.040 * scale),
                       (x, -0.262 * scale, 0.020 * scale)]
                emit_finger(pts, [r * scale * f for f in (0.80, 0.94, 1.0, 0.95, 0.88, 0.64)],
                            FINGER_ORDER[i], uv_v=(0.26, 0.66))
            thumb = [(cx + 0.010 * scale, -0.184 * scale, 0.014 * scale),
                     (cx + 0.032 * scale, -0.188 * scale, 0.028 * scale),
                     (cx + 0.050 * scale, -0.214 * scale, 0.048 * scale),
                     (cx + 0.046 * scale, -0.238 * scale, 0.054 * scale)]
            emit_finger(thumb, [0.0120 * scale, 0.0140 * scale, 0.0130 * scale, 0.0100 * scale],
                        'thumb', uv_v=(0.12, 0.42))
        elif pose == 'pen':
            for i, (dx, r) in enumerate(((-0.012, 0.0115), (0.009, 0.0110))):
                x = cx + dx * scale
                pts = [(x, -0.212 * scale, 0.016 * scale), (x, -0.225 * scale, 0.034 * scale),
                       (x, -0.246 * scale, 0.060 * scale), (x + 0.012 * scale, -0.260 * scale, 0.082 * scale),
                       (x + 0.016 * scale, -0.246 * scale, 0.098 * scale)]
                emit_finger(pts, [r * scale * f for f in (0.80, 0.96, 0.95, 0.86, 0.66)],
                            FINGER_ORDER[i], uv_v=(0.26, 0.64))
            for i, dx in enumerate((0.030, 0.046)):
                pts = [(cx + dx * scale, -0.210 * scale, 0.016 * scale),
                       (cx + dx * scale, -0.214 * scale, 0.022 * scale),
                       (cx + (dx - 0.006) * scale, -0.238 * scale, 0.044 * scale),
                       (cx + (dx - 0.012) * scale, -0.248 * scale, 0.060 * scale)]
                emit_finger(pts, [0.0090 * scale, 0.0105 * scale, 0.0100 * scale, 0.0080 * scale],
                            FINGER_ORDER[i + 2], uv_v=(0.26, 0.60))
            thumb = [(cx + 0.014 * scale, -0.184 * scale, 0.014 * scale),
                     (cx + 0.030 * scale, -0.186 * scale, 0.028 * scale),
                     (cx + 0.040 * scale, -0.214 * scale, 0.062 * scale),
                     (cx + 0.024 * scale, -0.236 * scale, 0.082 * scale),
                     (cx + 0.004 * scale, -0.230 * scale, 0.088 * scale)]
            emit_finger(thumb, [0.0120 * scale, 0.0138 * scale, 0.0130 * scale,
                                0.0115 * scale, 0.0085 * scale], 'thumb', uv_v=(0.12, 0.44))
        else:  # clipboard
            for i, dx in enumerate((-0.030, -0.010, 0.011, 0.031)):
                x = cx + dx * scale
                r = 0.0120 if i in (1, 2) else 0.0108
                pts = [(x, -0.212 * scale, 0.020 * scale),
                       (x, -0.224 * scale, 0.050 * scale), (x, -0.242 * scale, 0.080 * scale),
                       (x, -0.258 * scale, 0.082 * scale), (x, -0.268 * scale, 0.062 * scale),
                       (x, -0.258 * scale, 0.044 * scale)]
                emit_finger(pts, [r * scale * f for f in (0.80, 0.94, 1.0, 0.95, 0.88, 0.64)],
                            FINGER_ORDER[i], uv_v=(0.26, 0.66))
            thumb = [(cx - side * 0.014 * scale, -0.184 * scale, 0.024 * scale),
                     (cx - side * 0.030 * scale, -0.188 * scale, 0.046 * scale),
                     (cx - side * 0.050 * scale, -0.214 * scale, 0.068 * scale),
                     (cx - side * 0.046 * scale, -0.238 * scale, 0.075 * scale)]
            emit_finger(thumb, [0.0120 * scale, 0.0140 * scale, 0.0130 * scale, 0.0100 * scale],
                        'thumb', uv_v=(0.12, 0.42))

    v_palm_end = len(mesh.pos)
    if hasattr(mesh, 'wrist_spans'):
        mesh.wrist_spans.append((v_start, v_palm_end, suffix))


# ---------------------------------------------------------------- hair finish
def _ring(mesh, center, radius, tube_r, region, weights, axis='y', seg=14, tube_seg=4, uvfn=None):
    """Closed ring with explicit atlas UVs (safe for both Phase 2 and roster)."""
    if uvfn is None:
        def uvfn(region, u, v):
            return (float(u), float(v))
    cx, cy, cz = center
    pts, outward = [], []
    for i in range(seg):
        a = 2.0 * np.pi * i / seg
        ca, sa = np.cos(a), np.sin(a)
        if axis == 'y':
            pts.append((cx + radius * ca, cy, cz + radius * sa)); outward.append((ca, 0.0, sa))
        elif axis == 'x':
            pts.append((cx, cy + radius * ca, cz + radius * sa)); outward.append((0.0, ca, sa))
        else:
            pts.append((cx + radius * ca, cy + radius * sa, cz)); outward.append((ca, sa, 0.0))
    tube(mesh, pts, tube_r, region, weights, seg=tube_seg, closed=True, cap=False, outward=outward,
         uv_fn=lambda t, a: uvfn(region, a, 0.18 + 0.64 * t))


def _hp(x, y, z, hx, hz):
    return (x * hx, y, z * hz)


def ps2_hair_finish(mesh, cfg, style, uvfn=None):
    """Rooted sideburns and a tight nape roll shared by the human hair styles."""
    if style == 'none':
        return
    hx = cfg.get('head_x', 1.0)
    hz = cfg.get('head_z', 1.0)
    if uvfn is None:
        def uvfn(region, u, v):
            return (float(u), float(v))
    w = [(HEAD, 1.0)]

    # sideburn wedges rooted under the cap, tapering in front of each ear
    sb_r = (0.012, 0.011, 0.007, 0.0025) if style not in ('buzz',) else (0.009, 0.008, 0.005, 0.0018)
    for side in (1, -1):
        pts = [_hp(side * 0.090, 0.730, 0.030, hx, hz),
               _hp(side * 0.096, 0.704, 0.046, hx, hz),
               _hp(side * 0.095, 0.678, 0.044, hx, hz),
               _hp(side * 0.091, 0.656, 0.036, hx, hz)]
        tube(mesh, pts, [r * hx for r in sb_r], 'hair', w, seg=6, cap=True, outward=(side, 0, 0),
             uv_fn=lambda t, a: uvfn('hair', a, 0.10 + 0.62 * t))

    # nape roll closes the gap between the cap edge and the neck
    if style not in ('long', 'wavy', 'buzz'):
        ellipsoid_custom(mesh, (0.0, 0.664, -0.082 * hz),
                         (0.072 * hx, 0.020, 0.027 * hz), 'hair', w, lat_seg=5, lon_seg=12,
                         uv_fn=lambda u, v: uvfn('hair', u, 0.25 + 0.55 * v))

    if style == 'bun':
        # tightly wrapped bun root and two swept side strands
        for k, yy in enumerate((0.812, 0.838)):
            ring_tube(mesh, (0.0, yy, -0.060 * hz), 0.047 * hx, 0.007, 'hair', w,
                      axis='x', seg=12, tube_seg=4)
        for side in (1, -1):
            pts = [_hp(side * 0.062, 0.800, 0.048, hx, hz),
                   _hp(side * 0.088, 0.770, 0.046, hx, hz),
                   _hp(side * 0.094, 0.730, 0.034, hx, hz)]
            tube(mesh, pts, [0.010 * hx, 0.010 * hx, 0.004 * hx], 'hair', w, seg=6,
                 cap=True, outward=(side, 0, 0), uv_fn=lambda t, a: uvfn('hair', a, 0.12 + 0.68 * t))
    elif style == 'ponytail':
        # tension strands running from the crown into the ponytail tie
        for dx, rx in ((-0.030, 0.009), (0.0, 0.011), (0.030, 0.009)):
            pts = [_hp(dx, 0.806, 0.030, hx, hz), _hp(dx * 0.65, 0.830, -0.030, hx, hz),
                   _hp(dx * 0.25, 0.822, -0.074, hx, hz)]
            tube(mesh, pts, [rx * hx, rx * 1.1 * hx, rx * 0.7 * hx], 'hair', w, seg=6,
                 cap=True, outward=(dx * 4.0, 0.6, -0.4),
                 uv_fn=lambda t, a: uvfn('hair', a, 0.10 + 0.72 * t))
    elif style in ('combed', 'sidepart'):
        # low crown lock on the opposite side keeps the silhouette asymmetric
        pts = [_hp(-0.028, 0.824, -0.010, hx, hz), _hp(0.020, 0.832, -0.034, hx, hz),
               _hp(0.064, 0.810, -0.058, hx, hz)]
        tube(mesh, pts, [0.014 * hx, 0.016 * hx, 0.006 * hx], 'hair', w, seg=6, cap=True,
             outward=(0, 0.7, -0.5), uv_fn=lambda t, a: uvfn('hair', a, 0.12 + 0.70 * t))


# ---------------------------------------------------------------- gear / armour
def add_ps2_gear(mesh, char, cfg, uvfn=None):
    """Chunky armour plates with visible clearance gaps and readable trim."""
    if uvfn is None:
        def uvfn(region, u, v):
            return (float(u), float(v))
    if char not in ('captain-catastrophe', 'emerald-ace', 'midnight-mercy', 'chrome-reaper'):
        return
    wsh = lambda side: w_shoulder((side * 0.18, 0.45, 0.0), side, 0.25, 0.65)
    for side in (1, -1):
        cx = side * 0.190
        if char == 'captain-catastrophe':
            # raised domed shoulder guard above the epaulette, with gold rim
            ellipsoid_custom(mesh, (cx, 0.492, -0.004), (0.055, 0.022, 0.068), 'hoodie', wsh(side),
                             lat_seg=5, lon_seg=10,
                             uv_fn=lambda u, v: uvfn('hoodie', u, 0.05 + 0.55 * v))
            _ring(mesh, (cx, 0.486, -0.004), 0.056, 0.006, 'gold', wsh(side), axis='y',
                  seg=14, tube_seg=4, uvfn=uvfn)
            ellipsoid_custom(mesh, (cx - side * 0.024, 0.504, -0.004), (0.012, 0.007, 0.012),
                             'metal', wsh(side), lat_seg=4, lon_seg=8,
                             uv_fn=lambda u, v: uvfn('metal', u, v))
        elif char == 'emerald-ace':
            # compact leaf-green pauldrons with a gold edge
            ellipsoid_custom(mesh, (cx, 0.486, -0.002), (0.052, 0.022, 0.060), 'hoodie', wsh(side),
                             lat_seg=5, lon_seg=10,
                             uv_fn=lambda u, v: uvfn('hoodie', u, 0.10 + 0.60 * v))
            _ring(mesh, (cx, 0.480, -0.002), 0.053, 0.005, 'rib', wsh(side), axis='y',
                  seg=14, tube_seg=4, uvfn=uvfn)
            ellipsoid_custom(mesh, (cx + side * 0.030, 0.500, 0.0), (0.012, 0.008, 0.016),
                             'tank', wsh(side), lat_seg=4, lon_seg=8,
                             uv_fn=lambda u, v: uvfn('tank', u, v))
        elif char == 'midnight-mercy':
            # structured dark coat shoulder cap with a pale stitched edge
            ellipsoid_custom(mesh, (cx, 0.486, -0.006), (0.050, 0.020, 0.062), 'hoodie', wsh(side),
                             lat_seg=5, lon_seg=10,
                             uv_fn=lambda u, v: uvfn('hoodie', u, 0.10 + 0.55 * v))
            _ring(mesh, (cx, 0.480, -0.006), 0.051, 0.0045, 'tank', wsh(side), axis='y',
                  seg=14, tube_seg=4, uvfn=uvfn)
            box(mesh, (cx, 0.498, 0.030), (0.032, 0.010, 0.020), 'metal', wsh(side))
        else:  # chrome-reaper: layered steel collar guard over a dark clearance ring
            ellipsoid_custom(mesh, (cx, 0.492, -0.004), (0.058, 0.022, 0.070), 'metal', wsh(side),
                             lat_seg=5, lon_seg=10,
                             uv_fn=lambda u, v: uvfn('metal', u, 0.08 + 0.84 * v))
            _ring(mesh, (cx, 0.486, -0.004), 0.059, 0.007, 'frame', wsh(side), axis='y',
                  seg=14, tube_seg=4, uvfn=uvfn)
            ellipsoid_custom(mesh, (cx + side * 0.052, 0.492, 0.0), (0.010, 0.018, 0.018), 'rib',
                             wsh(side), lat_seg=4, lon_seg=8,
                             uv_fn=lambda u, v: uvfn('rib', u, v))


# ---------------------------------------------------------------- Bonehead
def add_bonehead_p5(mesh, uvfn=None):
    """Extra floating ribs, dark joint collars and visible jaw hinge pins."""
    if uvfn is None:
        def uvfn(region, u, v):
            return (float(u), float(v))
    wh = [(HEAD, 1.0)]
    wt = [(TORSO, 1.0)]
    # two extra floating ribs under the main cage, shorter and asymmetric
    for side, yb, yf, rx, rz, a0, a1 in ((1, 0.292, 0.278, 0.103, 0.078, np.pi - 0.30, 1.62),
                                         (-1, 0.280, 0.266, 0.088, 0.068, np.pi - 0.34, 1.72)):
        pts, rads = [], []
        n = 7
        for i in range(n + 1):
            t = i / n
            a = a0 + (a1 - a0) * t
            pts.append((side * rx * np.sin(a), yb + (yf - yb) * t + 0.004 * np.sin(np.pi * t),
                        -0.004 + rz * np.cos(a)))
            rads.append(0.0072 * (0.92 + 0.16 * np.sin(np.pi * t)))
        tube(mesh, pts, rads, 'tank', wt, seg=7, cap=True, outward=(side, 0, 0),
             uv_fn=lambda t, a: uvfn('tank', 0.1 + 0.8 * a, 0.12 + 0.76 * t))
    # Dark cartilage collars at shoulders, elbows, hips and knees so joints read.
    # Each collar is weighted to the limb segment that owns that joint, so it
    # travels with the bone in ragdoll poses instead of floating on the torso.
    joints = [
        ((0.176, 0.438, 0.004), 'x', 0.024, [(ARM_UL, 1.0)]),
        ((-0.176, 0.438, 0.004), 'x', 0.024, [(ARM_UR, 1.0)]),
        ((0.247, 0.130, 0.000), 'x', 0.021, [(ARM_LL, 1.0)]),
        ((-0.247, 0.130, 0.000), 'x', 0.021, [(ARM_LR, 1.0)]),
        ((0.104, -0.115, 0.000), 'x', 0.028, [(THIGH_L, 1.0)]),
        ((-0.104, -0.115, 0.000), 'x', 0.028, [(THIGH_R, 1.0)]),
        ((0.108, -0.485, 0.000), 'x', 0.028, [(SHIN_L, 1.0)]),
        ((-0.108, -0.485, 0.000), 'x', 0.028, [(SHIN_R, 1.0)]),
    ]
    for center, axis, rad, ww in joints:
        _ring(mesh, center, rad, 0.0055, 'hair', ww, axis=axis, seg=12, tube_seg=4, uvfn=uvfn)
    # brass jaw hinge pins through both condyles, fixed to the skull
    for side in (1, -1):
        pts = [(side * 0.060, 0.657, -0.008), (side * 0.102, 0.657, -0.008)]
        tube(mesh, pts, [0.0052, 0.0062], 'gold', wh, seg=7, cap=True, outward=(side, 0, 0),
             uv_fn=lambda t, a: uvfn('gold', a, 0.15 + 0.70 * t))
        ellipsoid_custom(mesh, (side * 0.104, 0.657, -0.008), (0.0075, 0.0085, 0.0085), 'steel', wh,
                         lat_seg=4, lon_seg=8, uv_fn=lambda u, v: uvfn('steel', u, v))
