"""Phase 6 — Everyday comedy and four tangible props.

Four existing roster flyers (nine-to-five, vacation-disaster, castaway,
crash-nurse) get approved Phase 2/3 model quality: real custom hands with
helper bones, leather/steel props built on real grip points, layered casts,
nurse seams and unobstructed faces. Identities, rigs and gameplay are unchanged.
"""
import numpy as np
from hero_mesh import (
    PELVIS, TORSO, HEAD, ARM_UL, ARM_LL, ARM_UR, ARM_LR,
    THIGH_L, SHIN_L, THIGH_R, SHIN_R, blend,
)
from hero_v2_atlas import uv
from hero_v2_parts import (
    loft, ellipsoid_custom, tube, panel, box, disc, ring_tube,
    w_torso_y, w_leg_y, w_arm_y, w_shoulder, w_neck_y,
)
from hero_v2_roster_human_parts import *  # noqa: F401,F403
from hero_v2_roster_human_parts import _hand_w, _skin_uvf
from hero_v2_roster_outfits import _cuff, _elliptical_band

# ------------------------------------------------------------------ helpers


def _tag_all(m, v0, helper, weight=1.0):
    m.tag(v0, len(m.pos), helper, weight)


def _relaxed_finger(m, side, name, pts, radii, w):
    v0 = len(m.pos)
    tube(m, pts, radii, 'skin', w, seg=7, cap=True, uv_fn=_skin_uvf)
    if m.tags is not None:
        m.tag(v0, len(m.pos), name + ('L' if side > 0 else 'R'), 1.0)


def _add_hand6_legacy(m, side, pose='relaxed', helpers=True, tag=True, cuff_region=None, cuff_y=-0.085):
    """Pre-Phase 05 roster hand kept below for reference; add_hand6 replaces it."""
    w = _hand_w(side)
    sx = side
    cx = side * 0.247
    v0 = len(m.pos)
    # wrist / lower palm
    tube(m, [(cx, -0.122, 0.0), (cx, -0.158, 0.002), (cx, -0.182, 0.004)],
         [0.041, 0.039, 0.038], 'skin', w, seg=10, cap=True, uv_fn=_skin_uvf)
    if pose == 'relaxed':
        ellipsoid_custom(m, (cx, -0.203, 0.006), (0.038, 0.045, 0.027), 'skin', w,
                         lat_seg=6, lon_seg=12, uv_fn=_skin_uvf)
        if helpers and tag:
            _tag_all(m, v0, 'wrist' + ('L' if side > 0 else 'R'))
        finger_specs = [
            ('index', 0.030, 0.072, 0.0105),
            ('middle', 0.010, 0.078, 0.0110),
            ('ring', -0.010, 0.073, 0.0105),
            ('little', -0.029, 0.060, 0.0095),
        ]
        for name, dz, length, r in finger_specs:
            z = 0.006 + dz
            pts = [(cx, -0.222, z), (cx + sx * 0.002, -0.222 - length * 0.45, z + 0.004),
                   (cx + sx * 0.004, -0.222 - length * 0.82, z + 0.010),
                   (cx + sx * 0.005, -0.222 - length, z + 0.003)]
            _relaxed_finger(m, side, name, pts, [r, r * 0.95, r * 0.86, r * 0.64], w)
        # thumb sits on the inner/front side
        pts = [(cx - sx * 0.028, -0.176, 0.028), (cx - sx * 0.036, -0.198, 0.043),
               (cx - sx * 0.036, -0.224, 0.048), (cx - sx * 0.030, -0.242, 0.043)]
        _relaxed_finger(m, side, 'thumb', pts, [0.0135, 0.0125, 0.0110, 0.0085], w)
        if tag and not (helpers and False):
            if tag and helpers:
                pass
            else:
                _tag_all(m, v0, 'wrist' + ('L' if side > 0 else 'R'))
    elif pose == 'briefcase':
        # palm facing down over the handle, four fingers curled over the bar
        ellipsoid_custom(m, (cx, -0.205, 0.018), (0.042, 0.040, 0.028), 'skin', w,
                         lat_seg=6, lon_seg=12, uv_fn=_skin_uvf)
        for i, dx in enumerate((-0.030, -0.010, 0.011, 0.031)):
            x = cx + dx
            r = 0.0125 if i in (1, 2) else 0.0115
            pts = [(x, -0.222, 0.024), (x, -0.238, 0.050), (x, -0.255, 0.050),
                   (x, -0.262, 0.026), (x, -0.252, 0.008)]
            tube(m, pts, [r, r, r * 0.96, r * 0.9, r * 0.68], 'skin', w, seg=7, cap=True, uv_fn=_skin_uvf)
        tube(m, [(cx + 0.030, -0.188, 0.022), (cx + 0.048, -0.214, 0.044),
                 (cx + 0.046, -0.238, 0.050), (cx + 0.034, -0.250, 0.038)],
             [0.0145, 0.0135, 0.0120, 0.0090], 'skin', w, seg=7, cap=True, uv_fn=_skin_uvf)
        _tag_all(m, v0, 'wristR')
    elif pose in ('camera', 'pen'):
        ellipsoid_custom(m, (cx, -0.203, 0.018), (0.040, 0.044, 0.027), 'skin', w,
                         lat_seg=6, lon_seg=12, uv_fn=_skin_uvf)
        if pose == 'camera':
            # fingers across the camera top-front edge
            for i, dx in enumerate((-0.030, -0.010, 0.011, 0.031)):
                x = cx + dx
                r = 0.0120 if i in (1, 2) else 0.0108
                pts = [(x, -0.224, 0.030), (x, -0.240, 0.058), (x, -0.258, 0.062),
                       (x, -0.270, 0.040), (x, -0.262, 0.020)]
                tube(m, pts, [r, r, r * 0.96, r * 0.9, r * 0.66], 'skin', w, seg=7, cap=True, uv_fn=_skin_uvf)
            tube(m, [(cx + 0.032, -0.188, 0.026), (cx + 0.050, -0.214, 0.048),
                     (cx + 0.046, -0.238, 0.054)], [0.0140, 0.0130, 0.0100], 'skin', w, seg=7, cap=True, uv_fn=_skin_uvf)
        else:
            # pen pinch: index + middle curl around the barrel, thumb opposes
            for dx, r in ((-0.012, 0.0115), (0.009, 0.0110)):
                x = cx + dx
                pts = [(x, -0.225, 0.034), (x, -0.246, 0.060), (x + 0.012, -0.260, 0.082),
                       (x + 0.016, -0.246, 0.098)]
                tube(m, pts, [r, r * 0.95, r * 0.86, r * 0.68], 'skin', w, seg=7, cap=True, uv_fn=_skin_uvf)
            for dx in (0.030, 0.046):
                tube(m, [(cx + dx, -0.214, 0.022), (cx + dx - 0.006, -0.238, 0.044),
                         (cx + dx - 0.012, -0.248, 0.060)], [0.0105, 0.0100, 0.0080],
                     'skin', w, seg=6, cap=True, uv_fn=_skin_uvf)
            tube(m, [(cx + 0.030, -0.186, 0.028), (cx + 0.040, -0.214, 0.062),
                     (cx + 0.024, -0.236, 0.082), (cx + 0.004, -0.230, 0.088)],
                 [0.0140, 0.0130, 0.0115, 0.0085], 'skin', w, seg=7, cap=True, uv_fn=_skin_uvf)
        _tag_all(m, v0, 'wristR' if side < 0 else 'wristL')
    elif pose == 'clipboard':
        ellipsoid_custom(m, (cx, -0.202, 0.036), (0.042, 0.046, 0.028), 'skin', w,
                         lat_seg=6, lon_seg=12, uv_fn=_skin_uvf)
        for i, dx in enumerate((-0.030, -0.010, 0.011, 0.031)):
            x = cx + dx
            r = 0.0120 if i in (1, 2) else 0.0108
            pts = [(x, -0.224, 0.050), (x, -0.242, 0.080), (x, -0.258, 0.082),
                   (x, -0.268, 0.062), (x, -0.258, 0.044)]
            tube(m, pts, [r, r, r * 0.96, r * 0.9, r * 0.66], 'skin', w, seg=7, cap=True, uv_fn=_skin_uvf)
        tube(m, [(cx - sx * 0.030, -0.188, 0.046), (cx - sx * 0.050, -0.214, 0.068),
                 (cx - sx * 0.046, -0.238, 0.075)], [0.0140, 0.0130, 0.0100], 'skin', w, seg=7, cap=True, uv_fn=_skin_uvf)
        _tag_all(m, v0, 'wristL')
    if cuff_region:
        ring_tube(m, (cx, cuff_y, 0.0), 0.045, 0.008, cuff_region, w, axis='y', seg=14, tube_seg=4)


def add_hand6(m, side, pose='relaxed', helpers=True, tag=True, cuff_region=None, cuff_y=-0.085):
    """Phase 05 continuous wrist-to-palm hand on the roster skin.

    pose: relaxed | briefcase | camera | clipboard | pen | cast
    """
    from hero_phase5 import add_ps2_hand
    add_ps2_hand(m, side, pose=pose, scale=1.0, region='skin', uvfn=_skin_uvf,
                 helpers=(helpers and tag), top_y=-0.090, tags=(helpers and tag))
    if cuff_region:
        ring_tube(m, (side * 0.247, cuff_y, 0.0), 0.045, 0.008, cuff_region, _hand_w(side),
                  axis='y', seg=14, tube_seg=4)


def add_watch6(m, cfg):
    cx = 0.247
    y = -0.148
    w = _hand_w(1)
    v0 = len(m.pos)
    # leather strap + brass bezel + readable dial
    ring_tube(m, (cx, y, 0.0), 0.044, 0.010, 'leather', w, axis='y', seg=14, tube_seg=5)
    box(m, (cx + 0.045, y, 0.020), (0.012, 0.050, 0.040), 'metal', w)
    disc(m, (cx + 0.052, y, 0.020), 0.024, 'metal', w, seg=16, axis='x')
    disc(m, (cx + 0.055, y, 0.020), 0.018, 'tank', w, seg=14, axis='x')
    box(m, (cx + 0.058, y + 0.005, 0.020), (0.003, 0.014, 0.003), 'frame', w)
    box(m, (cx + 0.058, y, 0.027), (0.003, 0.003, 0.012), 'frame', w)
    _tag_all(m, v0, 'wristL')


def add_briefcase6(m):
    """Proper rectangular leather work briefcase with two latches and raised handle."""
    w = _hand_w(-1)
    v0 = len(m.pos)
    cx, cy, cz = -0.262, -0.475, 0.022
    W, Ht, D = 0.420, 0.310, 0.132
    # leather shell and gusset
    box(m, (cx, cy, cz), (W, Ht, D), 'leather', w)
    box(m, (cx, cy + Ht * 0.5 - 0.022, cz), (W + 0.016, 0.048, D + 0.016), 'frame', w)
    for zf in (cz + D * 0.5 + 0.003, cz - D * 0.5 - 0.003):
        # front and back leather panels with stitched borders
        box(m, (cx, cy - 0.012, zf), (W - 0.070, Ht - 0.105, 0.010), 'leather', w)
        for dx in (-W * 0.5 + 0.030, W * 0.5 - 0.030):
            box(m, (cx + dx, cy, zf + 0.004), (0.012, Ht - 0.036, 0.008), 'frame', w)
        for dy in (-Ht * 0.5 + 0.026, Ht * 0.5 - 0.052):
            box(m, (cx, cy + dy, zf + 0.004), (W - 0.030, 0.012, 0.008), 'frame', w)
    # gusset pleats on both sides
    for sx in (-1, 1):
        box(m, (cx + sx * (W * 0.5 + 0.001), cy - 0.010, cz), (0.014, Ht - 0.090, D - 0.024), 'leather', w)
        box(m, (cx + sx * (W * 0.5 + 0.003), cy - 0.010, cz), (0.010, 0.014, D - 0.012), 'frame', w)
    # metal corner guards
    for sx in (-1, 1):
        for sy in (-1, 1):
            box(m, (cx + sx * (W * 0.5 - 0.010), cy + sy * (Ht * 0.5 - 0.010), cz),
                (0.042, 0.042, D + 0.010), 'metal', w)
            for zf in (cz + D * 0.5 + 0.004, cz - D * 0.5 - 0.004):
                ellipsoid_custom(m, (cx + sx * (W * 0.5 - 0.012), cy + sy * (Ht * 0.5 - 0.012), zf),
                                 (0.012, 0.012, 0.006), 'metal', w, lat_seg=4, lon_seg=8)
    # two latches on the front lid lip, plus lock plate
    for dx in (-0.122, 0.122):
        box(m, (cx + dx, cy + Ht * 0.5 - 0.070, cz + D * 0.5 + 0.010), (0.050, 0.060, 0.022), 'metal', w)
        box(m, (cx + dx, cy + Ht * 0.5 - 0.086, cz + D * 0.5 + 0.016), (0.034, 0.026, 0.020), 'frame', w)
        box(m, (cx + dx, cy + Ht * 0.5 - 0.044, cz + D * 0.5 + 0.018), (0.028, 0.024, 0.014), 'metal', w)
    box(m, (cx, cy + Ht * 0.5 - 0.070, cz + D * 0.5 + 0.008), (0.056, 0.044, 0.014), 'leather', w)
    box(m, (cx, cy + Ht * 0.5 - 0.070, cz + D * 0.5 + 0.015), (0.024, 0.022, 0.010), 'metal', w)
    # raised arched handle with leather-wrapped grip bar
    top = cy + Ht * 0.5 + 0.008
    grip_y = -0.242
    for dx in (-0.086, 0.086):
        tube(m, [(cx + dx, top - 0.006, cz), (cx + dx, top + 0.038, cz),
                 (cx + dx * 0.84, grip_y + 0.022, cz), (cx + dx * 0.72, grip_y, cz)],
             [0.014, 0.013, 0.013, 0.012], 'metal', w, seg=8, cap=True, outward=(0, 0, 1))
        box(m, (cx + dx, top + 0.010, cz), (0.038, 0.030, 0.050), 'metal', w)
    tube(m, [(cx - 0.072, grip_y + 0.005, cz), (cx - 0.030, grip_y, cz),
             (cx + 0.030, grip_y, cz), (cx + 0.072, grip_y + 0.005, cz)],
         [0.013, 0.016, 0.016, 0.013], 'frame', w, seg=9, cap=True, outward=(0, 0, 1))
    ellipsoid_custom(m, (cx, grip_y, cz), (0.062, 0.015, 0.018), 'leather', w, lat_seg=5, lon_seg=10)
    # travel stickers and a tucked newspaper edge
    box(m, (cx - 0.112, cy - 0.040, cz + D * 0.5 + 0.011), (0.056, 0.040, 0.006), 'tank', w, rot_y=0.0)
    box(m, (cx + 0.100, cy - 0.080, cz + D * 0.5 + 0.012), (0.040, 0.054, 0.004), 'rib', w)
    box(m, (cx + 0.020, cy + Ht * 0.5 - 0.026, cz + D * 0.5 + 0.006), (0.220, 0.016, 0.018), 'tank', w)
    _tag_all(m, v0, 'wristR')
    return {'center': (cx, cy, cz), 'size': (W, Ht, D), 'handle': (cx, grip_y, cz), 'gripBone': 'wristR'}


def add_tie6(m, cfg):
    """Neat shirt collar with a loose, slightly crooked tie on its own helper."""
    tc = cfg['torso_xz']
    z = 0.142 * tc
    v0 = len(m.pos)
    # collar wings framing the knot
    for side in (1, -1):
        panel(m, [(side * 0.018, 0.505, z * 0.93), (side * 0.086, 0.486, z * 0.72),
                  (side * 0.064, 0.434, z * 1.04), (side * 0.020, 0.466, z * 1.08)],
              'tank', w_torso_y(0.46), double=True)
    # knot pulled loose and low, blade hanging crooked before it is straightened
    box(m, (0.012, 0.438, z - 0.001), (0.050, 0.045, 0.022), 'rib', w_torso_y(0.40), rot_y=0.0)
    panel(m, [(-0.006, 0.420, z + 0.002), (0.036, 0.424, z + 0.002), (0.068, 0.150, z + 0.022),
              (0.032, 0.112, z + 0.024)], 'rib', w_torso_y(0.30), double=True)
    panel(m, [(-0.006, 0.420, z + 0.002), (0.032, 0.112, z + 0.024),
              (0.012, 0.120, z + 0.024), (-0.002, 0.146, z + 0.022)], 'rib', w_torso_y(0.30), double=True)
    _tag_all(m, v0, 'tie')
    return {'pivot': (0.0, 0.462, z)}


def add_boardshorts_leg(m, side, cfg):
    lc = cfg['leg_xz']
    sx = side
    pts = [(sx * 0.100, -0.020, 0.0), (sx * 0.103, -0.150, 0.0),
           (sx * 0.108, -0.290, 0.0), (sx * 0.111, -0.400, 0.0), (sx * 0.112, -0.438, 0.0)]
    rad = [0.100 * lc, 0.106 * lc, 0.104 * lc, 0.100 * lc, 0.108 * lc]
    ws = [w_leg_y(y, side) for _, y, _ in pts]
    tube(m, pts, rad, 'denim', ws, seg=12, cap=True, outward=(side, 0, 0),
         uv_fn=lambda t, a: uv('denim', a, 0.05 + 0.9 * t))
    # white side stripe and a double hem
    tube(m, [(sx * 0.196, -0.06, 0.01), (sx * 0.205, -0.22, 0.01), (sx * 0.207, -0.40, 0.01)],
         [0.007, 0.007, 0.006], 'tank', ws[1:4], seg=5, cap=True, outward=(side, 0, 0))
    ring_tube(m, (sx * 0.112, -0.424, 0.0), 0.108 * lc + 0.002, 0.009, 'tank', w_leg_y(-0.424, side),
              axis='y', seg=14, tube_seg=4)
    # cargo pocket
    panel(m, [(sx * 0.166, -0.20, 0.066), (sx * 0.118, -0.20, 0.086),
              (sx * 0.118, -0.31, 0.086), (sx * 0.166, -0.31, 0.064)], 'denim',
          w_leg_y(-0.25, side), double=True)


def add_boardshorts_pelvis(m, cfg, waist=0.062):
    tc = cfg['torso_xz']
    rings = [
        {'y': waist + 0.025, 'rx': 0.180 * tc, 'rz': 0.124 * tc, 'cz': -0.016, 'w': w_torso_y(waist + 0.025)},
        {'y': waist, 'rx': 0.196 * tc, 'rz': 0.136 * tc, 'cz': -0.016, 'w': w_torso_y(waist)},
        {'y': -0.045, 'rx': 0.195 * tc, 'rz': 0.140 * tc, 'cz': -0.014, 'w': blend((PELVIS, 0.8), (TORSO, 0.2))},
        {'y': -0.105, 'rx': 0.188 * tc, 'rz': 0.136 * tc, 'cz': -0.012, 'w': [(PELVIS, 1.0)]},
    ]
    loft(m, rings, 16, 'denim', weights=None, cap_bottom=False, cap_top=False,
         uv_fn=lambda u, v, r, i: uv('denim', u, 0.1 + 0.6 * v), superellipse=0.88)
    # waistband
    _elliptical_band(m, cfg, 0.056, 0.094, 0.194 * tc, 0.134 * tc, 'rib', w_torso_y(0.075), seg=18)


def add_camera6(m):
    """Real camera in the right hand: body, lens, glass, flash, dial, lugs, strap."""
    w = _hand_w(-1)
    v0 = len(m.pos)
    cx, cy, cz = -0.262, -0.306, 0.080
    S = 1.22

    def B(x, y, z, ww, hh, dd, region, rot=0.0):
        box(m, (cx + x * S, cy + y * S, cz + z * S), (ww * S, hh * S, dd * S), region, w, rot_y=rot)

    B(0, 0, 0, 0.128, 0.082, 0.060, 'frame')
    B(0, -0.018, 0, 0.132, 0.050, 0.064, 'leather')
    B(0, 0.036, 0, 0.132, 0.014, 0.064, 'metal')
    tube(m, [(cx + 0.006 * S, cy + 0.002 * S, cz + 0.026 * S), (cx + 0.006 * S, cy + 0.002 * S, cz + 0.066 * S),
             (cx + 0.006 * S, cy + 0.002 * S, cz + 0.084 * S)],
         [0.032 * S, 0.036 * S, 0.034 * S], 'metal', w, seg=18, cap=True, outward=(0, 0, 1))
    ring_tube(m, (cx + 0.006 * S, cy + 0.002 * S, cz + 0.062 * S), 0.036 * S, 0.006 * S, 'frame', w, axis='z', seg=18, tube_seg=4)
    ring_tube(m, (cx + 0.006 * S, cy + 0.002 * S, cz + 0.076 * S), 0.034 * S, 0.004 * S, 'metal', w, axis='z', seg=18, tube_seg=4)
    disc(m, (cx + 0.006 * S, cy + 0.002 * S, cz + 0.086 * S), 0.028 * S, 'frame', w, seg=18, axis='z')
    disc(m, (cx + 0.006 * S, cy + 0.002 * S, cz + 0.089 * S), 0.018 * S, 'eyes', w, seg=16, axis='z', glass=True)
    B(-0.040, 0.036, 0.012, 0.030, 0.018, 0.030, 'frame')
    B(-0.040, 0.047, 0.014, 0.020, 0.006, 0.018, 'tank')
    ellipsoid_custom(m, (cx + 0.040 * S, cy + 0.049 * S, cz), (0.012 * S, 0.012 * S, 0.012 * S), 'rib', w, lat_seg=5, lon_seg=10)
    ellipsoid_custom(m, (cx + 0.022 * S, cy + 0.047 * S, cz + 0.008 * S), (0.010 * S, 0.008 * S, 0.010 * S), 'metal', w, lat_seg=4, lon_seg=8)
    B(0.052, 0.026, 0.028, 0.022, 0.014, 0.008, 'tank')
    for sx in (-1, 1):
        B(sx * 0.070, 0.032, 0, 0.016, 0.016, 0.024, 'metal')
    # rear screen and control wheel (visible when the lens turns toward his face)
    B(0.004, 0.006, -0.0305, 0.084, 0.056, 0.004, 'frame')
    B(0.004, 0.006, -0.0325, 0.068, 0.040, 0.004, 'tank')
    ellipsoid_custom(m, (cx + 0.045 * S, cy + 0.030 * S, cz - 0.032 * S), (0.008 * S, 0.008 * S, 0.004 * S), 'metal', w, lat_seg=4, lon_seg=8)
    # strap anchors on both upper sides of the camera body
    for sx in (-1, 1):
        B(sx * 0.060, 0.048, 0.0, 0.014, 0.022, 0.020, 'metal')
    _tag_all(m, v0, 'wristR')
    # dark leather neck strap: a close collar loop that rests on the chest and waist
    for side in (1, -1):
        pts = [(side * 0.070, 0.480, 0.040), (side * 0.086, 0.485, -0.030), (side * 0.092, 0.440, -0.092),
               (side * 0.105, 0.350, -0.090)]
        bws = [w_neck_y(0.48), blend((HEAD, 0.35), (TORSO, 0.65)), w_torso_y(0.44), w_torso_y(0.35)]
        tube(m, pts, 0.008, 'leather', bws, seg=6, cap=True, outward=(side, 0, 0),
             uv_fn=lambda t, a: uv('leather', a, 0.15 + 0.7 * t))
        pts = [(side * 0.070, 0.480, 0.040), (side * 0.098, 0.430, 0.092), (side * 0.138, 0.330, 0.118),
               (side * 0.155, 0.210, 0.125), (side * 0.168, 0.095, 0.120)]
        ws = [w_torso_y(0.46), w_torso_y(0.40), w_torso_y(0.30), w_torso_y(0.20), w_leg_y if False else w_torso_y(0.1)]
        tube(m, pts, 0.0085, 'leather', ws, seg=6, cap=True, outward=(side, 0, 0),
             uv_fn=lambda t, a: uv('leather', a, 0.1 + 0.8 * t))
    # short camera strap: a slack loop from lug to lug around the right wrist
    v1 = len(m.pos)
    lug_l = (cx + 0.062 * S, cy + 0.048 * S, cz)
    lug_r = (cx - 0.062 * S, cy + 0.048 * S, cz)
    pts = [lug_l, (cx + 0.078 * S, cy - 0.030 * S, cz - 0.010), (cx + 0.030 * S, cy - 0.076 * S, cz - 0.016),
           (cx - 0.030 * S, cy - 0.080 * S, cz - 0.016), (cx - 0.078 * S, cy - 0.030 * S, cz - 0.010), lug_r]
    tube(m, pts, 0.0070, 'frame', w, seg=6, cap=True, outward=(0, 0, 1))
    _tag_all(m, v1, 'wristR')
    return {'camera': (cx, cy, cz), 'size': (0.128 * S, 0.082 * S, 0.060 * S), 'gripBone': 'wristR'}


def add_head_bandage6(m, cfg):
    hx = cfg.get('head_x', 1.0)
    hz = cfg.get('head_z', 1.0)
    w = [(HEAD, 1.0)]
    # layered plaster wraps sit outside the hair and cross the forehead above the brow
    for k, (y, rx, rz, a0) in enumerate(((0.716, 0.119, 0.126, 0.70), (0.742, 0.124, 0.132, 0.74),
                                          (0.768, 0.124, 0.132, 0.80), (0.794, 0.115, 0.123, 0.90),
                                          (0.818, 0.096, 0.104, 1.02))):
        rings = [
            {'y': y - 0.016, 'cx': 0.0, 'cz': 0.000, 'rx': rx * hx, 'rz': rz * hz, 'w': w},
            {'y': y + 0.016, 'cx': 0.0, 'cz': 0.000, 'rx': (rx - 0.004) * hx, 'rz': (rz - 0.004) * hz, 'w': w},
        ]
        for r in rings:
            r['a0'] = a0
            r['a1'] = 2 * np.pi - a0
        loft(m, rings, 22, 'tank', weights=None, arc='ring',
             uv_fn=lambda u, v, r, i, kk=k: uv('tank', u * 1.25, (v + kk * 0.21) % 1.0))
    # soft forehead pad and crossed knot with two tails at the back
    ellipsoid_custom(m, (0.006, 0.716, 0.100 * hz), (0.070 * hx, 0.026, 0.026), 'tank', w,
                     lat_seg=5, lon_seg=14, uv_fn=lambda u, v: uv('tank', u, v))
    ellipsoid_custom(m, (0.050, 0.770, -0.098 * hz), (0.030, 0.026, 0.024), 'tank', w,
                     lat_seg=5, lon_seg=10, uv_fn=lambda u, v: uv('tank', u, v))
    tube(m, [(0.060, 0.770, -0.104), (0.096, 0.728, -0.120), (0.108, 0.674, -0.108)],
         [0.014, 0.012, 0.007], 'tank', w, seg=7, cap=True, outward=(1, 0, 0))
    tube(m, [(0.050, 0.766, -0.108), (0.066, 0.716, -0.132), (0.060, 0.664, -0.122)],
         [0.013, 0.011, 0.006], 'tank', w, seg=7, cap=True, outward=(1, 0, 0))


def add_sling6(m, cfg):
    """Intact sling supporting the left forearm, with the left hand free."""
    tc = cfg['torso_xz']
    # wide shoulder strap from right shoulder across the chest
    pts = [(-0.092 * tc, 0.468, 0.096), (-0.040 * tc, 0.390, 0.142), (0.042 * tc, 0.286, 0.154),
           (0.122 * tc, 0.170, 0.142), (0.196, 0.060, 0.108), (0.230, -0.058, 0.082)]
    ws = [w_torso_y(0.45), w_torso_y(0.38), w_torso_y(0.28), w_torso_y(0.18),
          [(ARM_UL, 0.5), (ARM_LL, 0.5)], [(ARM_LL, 1.0)]]
    v1 = len(m.pos)
    pts = [(-0.088 * tc, 0.462, 0.112), (-0.042 * tc, 0.386, 0.150), (0.040 * tc, 0.284, 0.160),
           (0.118 * tc, 0.172, 0.150), (0.192, 0.070, 0.122), (0.232, -0.050, 0.092)]
    tube(m, pts, 0.026, 'tank', ws, seg=9, cap=True, outward=(0, 0, 1),
         uv_fn=lambda t, a: uv('tank', a * 0.9, 0.1 + 0.8 * t))
    m.ramp(v1, len(m.pos), 'wristL', 0.0, 0.22)
    # back strap around the neck
    tube(m, [(-0.092 * tc, 0.468, 0.096), (-0.078, 0.488, 0.020), (-0.020, 0.500, -0.060),
             (0.054, 0.488, -0.052)], 0.016, 'tank', w_neck_y(0.49), seg=8, cap=True)
    # forearm cradle: a plaster-white pouch that supports the arm without hiding the hand
    ellipsoid_custom(m, (0.250, -0.070, 0.032), (0.060, 0.096, 0.054), 'tank', [(ARM_LL, 1.0)],
                     lat_seg=7, lon_seg=12, uv_fn=lambda u, v: uv('tank', u, 0.15 + 0.7 * v))
    # cradle rim and lower support sling under the elbow
    ring_tube(m, (0.252, -0.026, 0.030), 0.060, 0.010, 'rib', [(ARM_LL, 1.0)], axis='y', seg=14, tube_seg=5)
    ring_tube(m, (0.252, -0.134, 0.030), 0.057, 0.011, 'rib', [(ARM_LL, 1.0)], axis='y', seg=14, tube_seg=5)
    tube(m, [(0.252, -0.034, 0.030), (0.265, -0.080, -0.028), (0.252, -0.136, 0.010)],
         [0.012, 0.014, 0.012], 'tank', [(ARM_LL, 1.0)], seg=6, cap=True, outward=(0, -1, 0))


def add_cast_wraps6(m, cfg):
    """Layered overlapping plaster wraps so the cast reads as many bandages."""
    tc = cfg['torso_xz']
    ac = cfg['arm_xz']
    # diagonal torso plaster strips
    for k, (y0, y1, x0) in enumerate(((0.410, 0.330, -0.150), (0.330, 0.245, 0.145), (0.250, 0.160, -0.140),
                                       (0.165, 0.075, 0.138), (0.075, -0.020, -0.132))):
        ymid = (y0 + y1) * 0.5
        rx = 0.196 * tc + 0.008
        rz = 0.140 * tc + 0.008
        pts = []
        for i in range(9):
            a = np.pi * (0.10 + 0.80 * i / 8) * (1 if k % 2 == 0 else -1) + (0.0 if k % 2 == 0 else np.pi)
            pts.append((rx * np.sin(a) * (1.0 if k % 2 == 0 else -1), ymshift(y0, y1, i / 8), -0.016 + rz * np.cos(a)))
        tube(m, pts, 0.016, 'tank', w_torso_y(ymid), seg=7, cap=True, outward=(0, 0, 1),
             uv_fn=lambda t, a, kk=k: uv('tank', a, (0.1 + 0.8 * t + kk * 0.17) % 1.0))
    # spiral arm bands and leg wraps
    for side in (1, -1):
        for y, r in ((0.120, 0.060), (0.030, 0.055), (-0.020, 0.052)):
            ring_tube(m, (side * 0.250, y, 0.0), r * ac + 0.024, 0.011, 'rib', w_arm_y(y, side), axis='y', seg=14, tube_seg=5)
        for y, r in ((-0.200, 0.096), (-0.300, 0.088), (-0.390, 0.078), (-0.590, 0.075), (-0.700, 0.066), (-0.790, 0.056)):
            ring_tube(m, (side * (0.100 if y > -0.35 else 0.108), y, 0.0), r * cfg['leg_xz'] + 0.028, 0.011, 'rib',
                      w_leg_y(y, side), axis='y', seg=14, tube_seg=5)
    # shoulder caps with layered strips
    for side in (1, -1):
        ring_tube(m, (side * 0.196, 0.352, 0.0), 0.070 * ac + 0.026, 0.013, 'tank',
                  w_shoulder((side * 0.196, 0.352, 0.0), side, 0.3, 0.8), axis='y', seg=14, tube_seg=5)


def ymshift(y0, y1, u):
    return y0 + (y1 - y0) * u


def add_clipboard6(m):
    """Clipboard with real paper, metal clip, two tick boxes and animated ticks."""
    w = _hand_w(1)
    cx, cy, cz = 0.247, -0.330, 0.072
    W, H, D = 0.198, 0.285, 0.018
    v0 = len(m.pos)
    box(m, (cx, cy, cz), (W, H, D), 'leather', w)
    box(m, (cx + W * 0.5 - 0.006, cy, cz), (0.012, H + 0.004, D + 0.008), 'frame', w)
    # paper stack
    box(m, (cx, cy + 0.006, cz + D * 0.5 + 0.004), (W - 0.034, H - 0.040, 0.006), 'tank', w)
    box(m, (cx, cy + 0.004, cz + D * 0.5 + 0.008), (W - 0.040, H - 0.048, 0.003), 'tank', w)
    # hospital header strip and print lines
    box(m, (cx, cy + H * 0.5 - 0.050, cz + D * 0.5 + 0.011), (W - 0.060, 0.020, 0.003), 'rib', w)
    for k in range(5):
        box(m, (cx - 0.006, cy + 0.030 - k * 0.032, cz + D * 0.5 + 0.010), (W - 0.090, 0.005, 0.002), 'frame', w)
    # two tick boxes
    for by in (-0.273, -0.325):
        box(m, (cx - 0.042, by, cz + D * 0.5 + 0.012), (0.040, 0.034, 0.004), 'frame', w)
        box(m, (cx - 0.042, by, cz + D * 0.5 + 0.014), (0.031, 0.025, 0.003), 'tank', w)
    # metal clip at the top edge
    box(m, (cx, cy + H * 0.5 - 0.004, cz + D * 0.5 + 0.010), (0.094, 0.040, 0.024), 'metal', w)
    ellipsoid_custom(m, (cx, cy + H * 0.5 + 0.018, cz + D * 0.5 + 0.008), (0.028, 0.014, 0.020), 'metal', w, lat_seg=4, lon_seg=8)
    box(m, (cx, cy + H * 0.5 + 0.004, cz + D * 0.5 + 0.024), (0.052, 0.024, 0.008), 'metal', w)
    _tag_all(m, v0, 'wristL')
    # Check marks: geometry around their helper pivots, hidden until the pen ticks.
    marks = []
    for idx, (mx, my) in enumerate(((cx - 0.039, -0.271), (cx - 0.039, -0.323))):
        helper = 'mark%dL' % (idx + 1)
        p0 = (mx, my, cz + D * 0.5 + 0.018)
        mv0 = len(m.pos)
        tube(m, [(mx - 0.012, my + 0.005, p0[2]), (mx - 0.003, my - 0.006, p0[2] + 0.001),
                 (mx + 0.014, my + 0.014, p0[2])], [0.0045, 0.0050, 0.0040], 'rib', w, seg=5, cap=True,
             outward=(0, 0, 1))
        _tag_all(m, mv0, helper)
        marks.append((helper, p0))
    return {'center': (cx, cy, cz), 'size': (W, H, D), 'paperZ': cz + D * 0.5 + 0.014,
            'boxes': [(cx - 0.039, -0.271), (cx - 0.039, -0.323)], 'marks': [p for _, p in marks],
            'gripBone': 'wristL'}


def add_pen6(m):
    """Retro pen held in the right hand: barrel, cap band, clip, metal tip."""
    w = _hand_w(-1)
    v0 = len(m.pos)
    x, y0, y1, z = -0.236, -0.158, -0.286, 0.074
    tube(m, [(x, y0, z), (x, y1, z)], [0.0085, 0.0075], 'frame', w, seg=8, cap=True, outward=(0, 0, 1))
    tube(m, [(x, y0 + 0.004, z), (x, y0 + 0.056, z)], [0.0095, 0.0095], 'rib', w, seg=8, cap=True, outward=(0, 0, 1))
    tube(m, [(x, y0 + 0.050, z), (x, y0 + 0.058, z)], [0.0105, 0.0105], 'metal', w, seg=8, cap=True, outward=(0, 0, 1))
    box(m, (x + 0.010, y0 + 0.030, z), (0.006, 0.040, 0.008), 'metal', w)
    tube(m, [(x, y1, z), (x, y1 - 0.022, z)], [0.0070, 0.0022], 'metal', w, seg=7, cap=True, outward=(0, 0, 1))
    box(m, (x, y1 - 0.023, z), (0.003, 0.006, 0.003), 'frame', w)
    _tag_all(m, v0, 'wristR')
    return {'tip': (x, y1 - 0.026, z), 'gripBone': 'wristR'}


# ================================================================== builders
def build_nine_to_five6(m, cfg):
    tc = cfg['torso_xz']
    add_neck(m, cfg)
    add_torso_shell(m, cfg, region='hoodie', hem=0.025, seg=16)
    for side in (1, -1):
        add_sleeve(m, side, cfg, region='hoodie', kind='long', extra=0.004, cap=True)
        _cuff(m, cfg, side, region='tank', y=-0.080, r=0.048, tube_r=0.011)
    # shirt placket and buttons
    for by in (0.390, 0.350, 0.310, 0.270, 0.230, 0.190, 0.150, 0.110):
        ellipsoid_custom(m, (0.0, by, 0.142 * tc), (0.008, 0.008, 0.006), 'metal', w_torso_y(by), lat_seg=3, lon_seg=6)
    # chest pocket with a neat stitched outline
    panel(m, [(0.070 * tc, 0.365, 0.139 * tc), (0.128 * tc, 0.365, 0.130 * tc),
              (0.128 * tc, 0.308, 0.132 * tc), (0.070 * tc, 0.308, 0.141 * tc)], 'hoodie', w_torso_y(0.34), double=True)
    tube(m, [(0.070 * tc, 0.365, 0.142 * tc), (0.128 * tc, 0.365, 0.133 * tc),
             (0.128 * tc, 0.308, 0.135 * tc), (0.070 * tc, 0.308, 0.144 * tc)],
         [0.004, 0.004, 0.004, 0.004], 'tank', w_torso_y(0.34), seg=5, cap=True, outward=(0, 0, 1))
    add_pelvis_piece(m, cfg, region='denim', style='pants', waist=0.060)
    for side in (1, -1):
        add_leg_tube(m, side, cfg, region='denim', style='pants')
        add_shoe(m, side, cfg, style='dress_shoes')
    add_belt(m, cfg, region='leather', y=0.070)
    add_tie6(m, cfg)
    add_briefcase6(m)
    add_watch6(m, cfg)
    add_hair(m, cfg, 'combed')
    add_glasses(m, cfg, 'round')
    add_hand6(m, 1, 'relaxed')
    add_hand6(m, -1, 'briefcase')
    return {'head', 'head_side', 'nose'}


def build_vacation_disaster6(m, cfg):
    tc = cfg['torso_xz']
    add_neck(m, cfg)
    add_torso_shell(m, cfg, region='hoodie', hem=-0.005, gap=0.44, seg=18, inner_region='tank')
    # loose back panel: covers the shoulder blades so the bare base torso never
    # pokes through the open shirt from behind
    back = []
    for (yy, rx, rz, cz) in [(0.260, 0.200, 0.136, -0.014), (0.320, 0.208, 0.150, -0.014),
                             (0.380, 0.222, 0.165, -0.014), (0.440, 0.228, 0.168, -0.013),
                             (0.490, 0.214, 0.158, -0.011), (0.520, 0.186, 0.138, -0.008),
                             (0.545, 0.132, 0.110, -0.004)]:
        back.append({'y': yy, 'rx': rx * tc, 'rz': rz * tc, 'cz': cz, 'w': w_torso_y(yy)})
    loft(m, back, 10, 'hoodie', weights=None, arc=(np.pi / 2, 3 * np.pi / 2), superellipse=0.88,
         uv_fn=lambda u, v, r, i: uv('hoodie', 0.25 + 0.5 * u, 0.68 + 0.30 * v))
    add_collar(m, cfg, region='hoodie', point=0.090, spread=0.092, y=0.480, z=0.102)
    for side in (1, -1):
        add_sleeve(m, side, cfg, region='hoodie', kind='short', extra=0.010, cap=True)
        add_arm_skin(m, side, cfg, region='skin', y_top=0.245, y_bot=-0.095)
        ring_tube(m, (side * 0.231, 0.245, 0.0), 0.060 * cfg['arm_xz'] + 0.014, 0.008, 'tank', w_arm_y(0.245, side),
                  axis='y', seg=12, tube_seg=4)
    _elliptical_band(m, cfg, -0.020, 0.004, 0.196 * tc, 0.136 * tc, 'hoodie', w_torso_y(0.0), seg=18)
    add_boardshorts_pelvis(m, cfg, waist=0.062)
    for side in (1, -1):
        add_boardshorts_leg(m, side, cfg)
        add_leg_skin(m, side, cfg, region='skin', y_top=-0.330, y_bot=-0.885)
        add_shoe(m, side, cfg, style='sandals')
    # drawstring with a little knot and loose ends
    for side in (1, -1):
        tube(m, [(0.0, 0.096, 0.142 * tc), (side * 0.022, 0.036, 0.146 * tc)], 0.007, 'tank',
             blend((PELVIS, 0.7), (TORSO, 0.3)), seg=5, cap=True)
        ellipsoid_custom(m, (side * 0.022, 0.030, 0.147 * tc), (0.009, 0.013, 0.009), 'tank', [(PELVIS, 1.0)], lat_seg=3, lon_seg=6)
    add_camera6(m)
    add_hair(m, cfg, 'buzz')
    add_glasses(m, cfg, 'sunglasses')
    add_hand6(m, 1, 'relaxed')
    add_hand6(m, -1, 'camera')
    return {'torso', 'head', 'head_side', 'nose'}


def build_castaway6(m, cfg):
    tc = cfg['torso_xz']
    add_neck(m, cfg)
    add_torso_shell(m, cfg, region='hoodie', hem=-0.035, seg=18, flare=0.010)
    add_pelvis_piece(m, cfg, region='hoodie', style='shorts', waist=0.075)
    rings = [
        {'y': 0.085, 'rx': 0.204 * tc, 'rz': 0.144 * tc, 'cz': -0.016, 'w': blend((PELVIS, 0.5), (TORSO, 0.5))},
        {'y': -0.020, 'rx': 0.200 * tc, 'rz': 0.142 * tc, 'cz': -0.014, 'w': blend((PELVIS, 0.85), (TORSO, 0.15))},
        {'y': -0.130, 'rx': 0.190 * tc, 'rz': 0.136 * tc, 'cz': -0.012, 'w': [(PELVIS, 1.0)]},
    ]
    loft(m, rings, 18, 'hoodie', weights=None, superellipse=0.88,
         uv_fn=lambda u, v, r, i: uv('hoodie', u, 0.05 + 0.8 * v))
    _elliptical_band(m, cfg, -0.010, 0.025, 0.208 * tc, 0.148 * tc, 'tank', blend((PELVIS, 0.7), (TORSO, 0.3)), seg=18)
    for side in (1, -1):
        add_leg_tube(m, side, cfg, region='hoodie', style='leggings', extra=0.018)
        add_sleeve(m, side, cfg, region='hoodie', kind='cast', extra=0.020, cap=True)
        add_shoe(m, side, cfg, style='slippers')
    _elliptical_band(m, cfg, -0.160, -0.125, 0.198 * tc, 0.142 * tc, 'hoodie', [(PELVIS, 1.0)], seg=18)
    add_cast_wraps6(m, cfg)
    add_sling6(m, cfg)
    add_head_bandage6(m, cfg)
    add_hair(m, cfg, 'shag')
    add_hand6(m, 1, 'relaxed')
    add_hand6(m, -1, 'relaxed')
    return {'head', 'head_side', 'nose'}


def add_stethoscope6(m, cfg):
    tc = cfg['torso_xz']
    w_t = w_torso_y(0.36)
    # tubing rests on the shoulders and lies flat against the uniform
    pts = [(-0.070 * tc, 0.466, 0.092), (-0.082 * tc, 0.420, 0.132), (-0.068 * tc, 0.330, 0.150),
           (-0.036 * tc, 0.258, 0.146), (0.010 * tc, 0.258, 0.142), (0.050 * tc, 0.300, 0.144)]
    ws = [w_neck_y(0.466), w_t, w_t, w_t, w_t, w_t]
    tube(m, pts, 0.0090, 'frame', ws, seg=7, cap=True, outward=(0, 0, 1))
    # earpieces curve up beside the collar and stay clear of the face
    for side in (1, -1):
        tube(m, [(side * 0.070 * tc, 0.468, 0.070), (side * 0.088 * tc, 0.492, 0.046),
                 (side * 0.098 * tc, 0.514, 0.020)], [0.009, 0.008, 0.006], 'frame',
             w_neck_y(0.49), seg=6, cap=True, outward=(side, 0, 0))
        ellipsoid_custom(m, (side * 0.100 * tc, 0.520, 0.018), (0.011, 0.015, 0.011), 'tank',
                         w_neck_y(0.49), lat_seg=4, lon_seg=6)
    # chest piece resting flat on the outfit
    disc(m, (0.006 * tc, 0.262, 0.156), 0.032, 'metal', w_t, seg=18, axis='z')
    disc(m, (0.006 * tc, 0.262, 0.161), 0.022, 'tank', w_t, seg=16, axis='z')
    ring_tube(m, (0.006 * tc, 0.262, 0.161), 0.025, 0.0045, 'frame', w_t, axis='z', seg=18, tube_seg=4)


def add_nurse_seams(m, cfg):
    """Retro nursing seams: collar piping, princess seams, panel seams, hems."""
    tc = cfg['torso_xz']
    wb = w_torso_y(0.26)
    for side in (1, -1):
        # front princess seams from shoulder to waist
        pts = [(side * 0.092 * tc, 0.430, 0.130), (side * 0.083 * tc, 0.340, 0.150),
               (side * 0.072 * tc, 0.240, 0.150), (side * 0.076 * tc, 0.120, 0.148)]
        tube(m, pts, 0.0044, 'rib', w_torso_y(0.28), seg=5, cap=True, outward=(0, 0, 1))
        # shoulder yoke seam
        tube(m, [(side * 0.035 * tc, 0.462, 0.108), (side * 0.100 * tc, 0.440, 0.112),
                 (side * 0.140 * tc, 0.402, 0.100)], 0.0040, 'rib', w_torso_y(0.42), seg=5, cap=True, outward=(0, 0, 1))
    # waist seam
    _elliptical_band(m, cfg, 0.095, 0.106, 0.194 * tc, 0.139 * tc, 'rib', blend((PELVIS, 0.6), (TORSO, 0.4)), seg=20)
    # skirt seams follow the real ellipse of the skirt at each height
    for frac in (-0.62, 0.0, 0.62):
        pts = []
        for y in (0.090, 0.010, -0.080, -0.170, -0.252):
            t = (0.105 - y) / (0.105 + 0.265)
            rx = 0.186 * tc * 0.98 + 0.060 * t
            rz = 0.128 * tc * 0.98 + 0.060 * 0.85 * t
            x = frac * rx * 0.94
            z = -0.016 + rz * np.sqrt(max(0.04, 1.0 - (x / rx) ** 2)) + 0.004
            pts.append((x, y, z))
        tube(m, pts, 0.0042, 'rib', blend((PELVIS, 0.75), (TORSO, 0.25)), seg=5, cap=True, outward=(0, 0, 1))
    # sleeve cuff piping
    for side in (1, -1):
        ring_tube(m, (side * 0.230, 0.248, 0.0), 0.060 * cfg['arm_xz'] + 0.016, 0.007, 'rib', w_arm_y(0.248, side),
                  axis='y', seg=14, tube_seg=4)
    # apron bib top seam and buttons
    tube(m, [(-0.076, 0.398, 0.150 * tc), (0.076, 0.398, 0.150 * tc)], 0.0045, 'rib', wb, seg=5, cap=True, outward=(0, 0, 1))
    for by in (0.370, 0.310, 0.250, 0.190):
        ellipsoid_custom(m, (0.0, by, 0.152 * tc), (0.007, 0.007, 0.005), 'rib', w_torso_y(by), lat_seg=3, lon_seg=6)


def build_crash_nurse6(m, cfg):
    tc = cfg['torso_xz']
    add_neck(m, cfg)
    add_torso_shell(m, cfg, region='hoodie', hem=0.080, seg=16)
    add_skirt_shell(m, cfg, region='hoodie', top_y=0.105, hem=-0.265, flare=0.060, seg=18, top_scale=0.98)
    # apron bib and skirt panel
    panel(m, [(-0.078, 0.400, 0.150 * tc), (0.078, 0.400, 0.150 * tc),
              (0.110, 0.090, 0.146 * tc), (-0.110, 0.090, 0.146 * tc)], 'tank', w_torso_y(0.25), double=True)
    panel(m, [(-0.110, 0.092, 0.150 * tc), (0.110, 0.092, 0.150 * tc),
              (0.150, -0.210, 0.196 * tc), (-0.150, -0.210, 0.196 * tc)], 'tank',
          blend((PELVIS, 0.7), (TORSO, 0.3)), double=True)
    for side in (1, -1):
        tube(m, [(side * 0.13, 0.105, 0.080), (side * 0.195 * tc, 0.100, -0.010),
                 (side * 0.170 * tc, 0.085, -0.110)], [0.014, 0.013, 0.010], 'tank',
             blend((PELVIS, 0.65), (TORSO, 0.35)), seg=6, cap=True)
    # red cross on the chest
    cxn, cyn, czn = 0.070 * tc, 0.345, 0.150 * tc
    box(m, (cxn, cyn, czn), (0.026, 0.064, 0.008), 'rib', w_torso_y(0.34))
    box(m, (cxn, cyn, czn + 0.002), (0.064, 0.026, 0.008), 'rib', w_torso_y(0.34))
    add_collar(m, cfg, region='hoodie', point=0.070, spread=0.070, y=0.480, z=0.098)
    panel(m, [(0.070 * tc, 0.300, 0.148 * tc), (0.118 * tc, 0.300, 0.140 * tc),
              (0.118 * tc, 0.250, 0.142 * tc), (0.070 * tc, 0.250, 0.150 * tc)], 'hoodie', w_torso_y(0.28), double=True)
    for side in (1, -1):
        add_sleeve(m, side, cfg, region='hoodie', kind='short', extra=0.004, cap=True)
        add_arm_skin(m, side, cfg, region='skin', y_top=0.245, y_bot=-0.095)
    for side in (1, -1):
        add_leg_tube(m, side, cfg, region='denim', style='leggings')
        add_shoe(m, side, cfg, style='clogs')
    add_nurse_seams(m, cfg)
    add_stethoscope6(m, cfg)
    add_badge(m, cfg)
    add_hair(m, cfg, 'bun')
    add_nurse_cap(m, cfg)
    add_clipboard6(m)
    add_pen6(m)
    add_hand6(m, 1, 'clipboard')
    add_hand6(m, -1, 'pen')
    return {'head', 'head_side', 'nose'}


PHASE6_BUILDERS = {
    'nine-to-five': build_nine_to_five6,
    'vacation-disaster': build_vacation_disaster6,
    'castaway': build_castaway6,
    'crash-nurse': build_crash_nurse6,
}
