"""Arms, hands, jeans, legs and trainers for the skinned hero."""
import numpy as np
from hero_mesh import (PELVIS, TORSO, ARM_UL, ARM_LL, ARM_UR, ARM_LR,
                       THIGH_L, SHIN_L, THIGH_R, SHIN_R,
                       uv_region, blend, loft_y, loft_z, tube_path, ellipsoid, smoothstep)
from hero_cfg import CFG


def arm_bones(side):
    return (ARM_UL, ARM_LL) if side > 0 else (ARM_UR, ARM_LR)


def leg_bones(side):
    return (THIGH_L, SHIN_L) if side > 0 else (THIGH_R, SHIN_R)


def build_arm(mesh, s):
    upper, lower = arm_bones(s)
    # hoodie sleeve: deltoid cap into the torso, biceps, elbow overlap
    specs = [
        (0.112, 0.236, 0.050, 0.052, [(lower, 0.55), (upper, 0.45)]),
        (0.160, 0.234, 0.051, 0.052, [(upper, 0.85), (lower, 0.15)]),
        (0.220, 0.229, 0.053, 0.054, [(upper, 1.0)]),
        (0.300, 0.222, 0.057, 0.058, [(upper, 1.0)]),
        (0.370, 0.214, 0.061, 0.062, [(upper, 1.0)]),
        (0.432, 0.198, 0.064, 0.065, [(TORSO, 0.32), (upper, 0.68)]),
        (0.460, 0.188, 0.058, 0.060, [(TORSO, 0.66), (upper, 0.34)]),
        (0.478, 0.170, 0.044, 0.046, [(TORSO, 0.86), (upper, 0.14)]),
    ]
    rings = []
    for j, (y, cx, rx, rz, w) in enumerate(specs):
        rings.append({'y': y, 'cx': s * cx, 'rx': rx, 'rz': rz, 'w': w,
                      'uv_row': (y - 0.112) / 0.356})
    loft_y(mesh, rings, 12,
           lambda u, row, r, i: uv_region('hoodie', u, row),
           upper, cap_bottom=True, cap_top=True)

    # forearm sleeve and ribbed cuff
    specs = [
        (-0.158, 0.240, 0.041, 0.044, [(lower, 1.0)], 'rib'),
        (-0.135, 0.240, 0.039, 0.042, [(lower, 1.0)], 'rib'),
        (-0.108, 0.240, 0.039, 0.042, [(lower, 1.0)], 'hoodie'),
        (-0.075, 0.239, 0.040, 0.043, [(lower, 1.0)], 'hoodie'),
        (0.000, 0.238, 0.043, 0.046, [(lower, 1.0)], 'hoodie'),
        (0.060, 0.237, 0.047, 0.050, [(lower, 1.0)], 'hoodie'),
        (0.112, 0.236, 0.050, 0.052, [(upper, 0.45), (lower, 0.55)], 'hoodie'),
        (0.158, 0.234, 0.051, 0.053, [(upper, 0.80), (lower, 0.20)], 'hoodie'),
    ]
    rings = []
    for j, (y, cx, rx, rz, w, reg) in enumerate(specs):
        rings.append({'y': y, 'cx': s * cx, 'rx': rx, 'rz': rz, 'w': w,
                      'uv_row': (y + 0.158) / 0.316, 'reg': reg})
    loft_y(mesh, rings, 12,
           lambda u, row, r, i: uv_region(r['reg'], u, row),
           lower, cap_bottom=True, cap_top=True)

    build_hand(mesh, s, lower)


def build_hand(mesh, s, lower):
    # wrist skin emerging from the cuff
    wrist = [
        {'y': -0.190, 'cx': s * 0.241, 'rx': 0.027, 'rz': 0.032, 'w': lower, 'uv_row': 0.2},
        {'y': -0.165, 'cx': s * 0.241, 'rx': 0.026, 'rz': 0.030, 'w': lower, 'uv_row': 0.4},
        {'y': -0.140, 'cx': s * 0.240, 'rx': 0.027, 'rz': 0.031, 'w': lower, 'uv_row': 0.6},
    ]
    loft_y(mesh, wrist, 10,
           lambda u, row, r, i: uv_region('skin', u, 0.25 + row * 0.5),
           lower, cap_bottom=True, cap_top=True)

    # palm: thinner across x (palm faces inward), broad across z
    palm = [
        {'y': -0.225, 'cx': s * 0.241, 'rx': 0.022, 'rz': 0.041, 'w': lower, 'uv_row': 0.85},
        {'y': -0.205, 'cx': s * 0.241, 'rx': 0.024, 'rz': 0.043, 'w': lower, 'uv_row': 0.65},
        {'y': -0.180, 'cx': s * 0.241, 'rx': 0.0255, 'rz': 0.038, 'w': lower, 'uv_row': 0.45},
        {'y': -0.158, 'cx': s * 0.241, 'rx': 0.025, 'rz': 0.032, 'w': lower, 'uv_row': 0.25},
        {'y': -0.145, 'cx': s * 0.241, 'rx': 0.023, 'rz': 0.028, 'w': lower, 'uv_row': 0.15},
    ]
    loft_y(mesh, palm, 10,
           lambda u, row, r, i: uv_region('skin', u, row),
           lower, cap_bottom=True, cap_top=True, superellipse=0.85)

    fingers = [
        (0.036, 0.094, 0.0088),  # index (front)
        (0.017, 0.104, 0.0090),  # middle
        (-0.002, 0.097, 0.0086), # ring
        (-0.021, 0.077, 0.0076), # pinky
    ]
    for z0, length, rad in fingers:
        pts, ws, ts = [], [], []
        for k in range(5):
            t = k / 4.0
            pts.append((s * (0.241 - 0.004 * t - 0.016 * t * t),
                        -0.210 - length * t,
                        z0 + 0.010 * t * t))
            r = rad * (0.78 + 0.28 * np.sin(np.pi * min(1.0, t * 1.4)) - 0.20 * t)
            ws.append(max(0.0050, r))
            ts.append(max(0.0050, r))
        tube_path(mesh, pts, ws, ts, 6,
                  lambda v, u: uv_region('skin', u, 0.15 + v * 0.55),
                  lower, outward=(0, 0, 1), cap_start=True, cap_end=True)
        # fingernail on the palm-facing side of the tip
        tip = pts[-1]
        ellipsoid(mesh, (tip[0] - s * 0.0052, tip[1] + 0.010, tip[2] + 0.001),
                  (0.0022, 0.0060, 0.0046),
                  lambda v, u: uv_region('nail', u, v), lower, 4, 6)

    thumb_pts = [
        (s * 0.226, -0.168, 0.030),
        (s * 0.212, -0.185, 0.044),
        (s * 0.202, -0.205, 0.052),
        (s * 0.198, -0.228, 0.054),
    ]
    tr = [0.0115, 0.0105, 0.0090, 0.0075]
    tube_path(mesh, thumb_pts, tr, tr, 6,
              lambda v, u: uv_region('skin', u, 0.2 + v * 0.5),
              lower, outward=(0, 0, 1), cap_start=True, cap_end=True)
    ellipsoid(mesh, (s * 0.198 - s * 0.005, -0.220, 0.061), (0.0022, 0.0055, 0.0042),
              lambda v, u: uv_region('nail', u, v), lower, 4, 6)


def pelvis_w(x, z, a):
    # hips deform a little with each thigh below the waistband
    t = smoothstep(-0.035, -0.115, 0.0)  # placeholder to keep signature simple
    y_factor = 1.0
    side = THIGH_L if x >= 0 else THIGH_R
    return blend((PELVIS, 0.72), (side, 0.28))


def build_pelvis(mesh):
    specs = [
        (-0.100, 0.120, 0.072, 0.000),
        (-0.085, 0.150, 0.090, 0.000),
        (-0.050, 0.160, 0.097, -0.001),
        (-0.010, 0.157, 0.096, -0.001),
        (0.025, 0.152, 0.094, -0.001),
        (0.055, 0.146, 0.092, -0.001),
    ]
    rings = []
    for j, (y, rx, rz, cz) in enumerate(specs):
        def make_w(px, pz, a, yy=y):
            if yy < -0.045:
                side = THIGH_L if px >= 0 else THIGH_R
                t = smoothstep(-0.045, -0.120, yy) * 0.42 * smoothstep(0.02, 0.09, abs(px))
                return blend((PELVIS, 1.0 - t), (side, t))
            return PELVIS
        rings.append({'y': y, 'rx': rx, 'rz': rz, 'cz': cz, 'w': PELVIS, 'wfn': make_w,
                      'uv_row': (y + 0.100) / 0.155})
    loft_y(mesh, rings, 18,
           lambda u, row, r, i: uv_region('denim', u, row),
           PELVIS, cap_bottom=True, cap_top=True, superellipse=0.92)

    # back patch pockets: denim panels slightly proud of the seat
    for s in (-1, 1):
        ellipsoid(mesh, (s * 0.078, -0.018, -0.096), (0.040, 0.047, 0.007),
                  lambda v, u: uv_region('denim', 0.2 + u * 0.6, 0.2 + v * 0.6),
                  PELVIS, 6, 10)


def build_leg(mesh, s):
    thigh, shin = leg_bones(s)
    thigh_specs = [
        (-0.515, 0.108, 0.067, 0.069, [(shin, 0.55), (thigh, 0.45)]),
        (-0.450, 0.107, 0.071, 0.073, [(thigh, 0.86), (shin, 0.14)]),
        (-0.380, 0.107, 0.078, 0.081, [(thigh, 1.0)]),
        (-0.300, 0.106, 0.086, 0.089, [(thigh, 1.0)]),
        (-0.220, 0.104, 0.092, 0.096, [(thigh, 1.0)]),
        (-0.150, 0.103, 0.095, 0.100, [(thigh, 0.94), (PELVIS, 0.06)]),
        (-0.080, 0.102, 0.093, 0.099, [(thigh, 0.72), (PELVIS, 0.28)]),
        (-0.025, 0.100, 0.088, 0.094, [(thigh, 0.38), (PELVIS, 0.62)]),
    ]
    rings = []
    for y, cx, rx, rz, w in thigh_specs:
        rings.append({'y': y, 'cx': s * cx, 'rx': rx, 'rz': rz, 'w': w,
                      'uv_row': (y + 0.515) / 0.49})
    loft_y(mesh, rings, 12,
           lambda u, row, r, i: uv_region('denim', u, row),
           thigh, cap_bottom=True, cap_top=True)

    shin_specs = [
        (-0.855, 0.110, 0.068, 0.070, [(shin, 1.0)]),
        (-0.830, 0.110, 0.069, 0.071, [(shin, 1.0)]),
        (-0.760, 0.110, 0.071, 0.074, [(shin, 1.0)]),
        (-0.680, 0.110, 0.074, 0.077, [(shin, 1.0)]),
        (-0.620, 0.110, 0.075, 0.078, [(shin, 1.0)]),
        (-0.560, 0.110, 0.073, 0.076, [(shin, 1.0)]),
        (-0.500, 0.110, 0.070, 0.072, [(shin, 0.82), (thigh, 0.18)]),
        (-0.455, 0.110, 0.067, 0.069, [(shin, 0.48), (thigh, 0.52)]),
    ]
    rings = []
    for y, cx, rx, rz, w in shin_specs:
        rings.append({'y': y, 'cx': s * cx, 'rx': rx, 'rz': rz, 'w': w,
                      'uv_row': (y + 0.855) / 0.40})
    loft_y(mesh, rings, 12,
           lambda u, row, r, i: uv_region('denim', u, row),
           shin, cap_bottom=True, cap_top=True)

    # rolled hem at the ankle
    cuff = [
        {'y': -0.865, 'cx': s * 0.110, 'rx': 0.071, 'rz': 0.073, 'w': shin, 'uv_row': 0.0},
        {'y': -0.850, 'cx': s * 0.110, 'rx': 0.073, 'rz': 0.075, 'w': shin, 'uv_row': 0.5},
        {'y': -0.832, 'cx': s * 0.110, 'rx': 0.071, 'rz': 0.073, 'w': shin, 'uv_row': 1.0},
    ]
    loft_y(mesh, cuff, 12,
           lambda u, row, r, i: uv_region('denim', u, row * 0.4 + 0.1),
           shin, cap_bottom=False, cap_top=False)

    build_shoe(mesh, s, shin)


def build_shoe(mesh, s, shin):
    cx = s * 0.110
    # outsole: rounded box, slight toe spring
    sole = [
        {'z': -0.088, 'cx': cx, 'cy': -0.934, 'rx': 0.034, 'ry': 0.014, 'w': shin, 'uv_row': 0.0},
        {'z': -0.060, 'cx': cx, 'cy': -0.934, 'rx': 0.041, 'ry': 0.015, 'w': shin, 'uv_row': 0.15},
        {'z': -0.015, 'cx': cx, 'cy': -0.934, 'rx': 0.045, 'ry': 0.015, 'w': shin, 'uv_row': 0.3},
        {'z': 0.040, 'cx': cx, 'cy': -0.934, 'rx': 0.048, 'ry': 0.015, 'w': shin, 'uv_row': 0.45},
        {'z': 0.100, 'cx': cx, 'cy': -0.934, 'rx': 0.050, 'ry': 0.015, 'w': shin, 'uv_row': 0.62},
        {'z': 0.150, 'cx': cx, 'cy': -0.934, 'rx': 0.047, 'ry': 0.014, 'w': shin, 'uv_row': 0.78},
        {'z': 0.185, 'cx': cx, 'cy': -0.935, 'rx': 0.038, 'ry': 0.012, 'w': shin, 'uv_row': 0.9},
        {'z': 0.205, 'cx': cx, 'cy': -0.938, 'rx': 0.020, 'ry': 0.008, 'w': shin, 'uv_row': 1.0},
    ]
    loft_z(mesh, sole, 12,
           lambda u, row, r, i: uv_region('sole', u, row),
           shin, round_exp=0.55)

    upper = [
        {'z': -0.088, 'cx': cx, 'cy': -0.876, 'rx': 0.033, 'ry': 0.040, 'w': shin, 'uv_row': 0.0},
        {'z': -0.055, 'cx': cx, 'cy': -0.858, 'rx': 0.040, 'ry': 0.058, 'w': shin, 'uv_row': 0.12},
        {'z': -0.015, 'cx': cx, 'cy': -0.855, 'rx': 0.044, 'ry': 0.061, 'w': shin, 'uv_row': 0.25},
        {'z': 0.030, 'cx': cx, 'cy': -0.868, 'rx': 0.047, 'ry': 0.050, 'w': shin, 'uv_row': 0.4},
        {'z': 0.085, 'cx': cx, 'cy': -0.882, 'rx': 0.049, 'ry': 0.036, 'w': shin, 'uv_row': 0.56},
        {'z': 0.135, 'cx': cx, 'cy': -0.895, 'rx': 0.047, 'ry': 0.025, 'w': shin, 'uv_row': 0.72},
        {'z': 0.175, 'cx': cx, 'cy': -0.904, 'rx': 0.039, 'ry': 0.018, 'w': shin, 'uv_row': 0.86},
        {'z': 0.200, 'cx': cx, 'cy': -0.912, 'rx': 0.022, 'ry': 0.007, 'w': shin, 'uv_row': 1.0},
    ]
    loft_z(mesh, upper, 12,
           lambda u, row, r, i: uv_region('shoe', u, row),
           shin, round_exp=0.68)

    # tongue panel following the instep
    top_at = {0.02: -0.820, 0.05: -0.834, 0.085: -0.846, 0.115: -0.858, 0.140: -0.868}
    tongue_pts = [(cx, top_at[z] + 0.002, z) for z in (0.02, 0.05, 0.085, 0.115, 0.140)]
    tube_path(mesh, tongue_pts, 0.028, 0.0035, 6,
              lambda v, u: uv_region('dark', u, v), shin,
              outward=(0, 1, 0), cap_start=True, cap_end=True)

    # four lace bars across the top
    for z in (0.038, 0.070, 0.102, 0.134):
        ytop = np.interp(z, [0.02, 0.05, 0.085, 0.115, 0.140], [-0.820, -0.834, -0.846, -0.858, -0.868])
        pts = []
        for k in range(5):
            x = cx + (-0.031 + 0.062 * k / 4)
            arch = 0.004 * (1 - (k / 4 * 2 - 1) ** 2)
            pts.append((x, ytop + 0.006 + arch, z + 0.004 * np.sin((k / 4) * np.pi)))
        tube_path(mesh, pts, 0.0028, 0.0028, 5,
                  lambda v, u: uv_region('tank', u, v), shin,
                  outward=(0, 1, 0), cap_start=True, cap_end=True)

    # toe cap seam and heel pull tab
    seam = []
    for k in range(7):
        x = cx + (-0.036 + 0.072 * k / 6)
        y = -0.898 + 0.010 * abs(k - 3) / 3
        seam.append((x, y, 0.170))
    tube_path(mesh, seam, 0.0022, 0.0022, 5,
              lambda v, u: uv_region('rib', u, v), shin,
              outward=(0, 1, 0), cap_start=True, cap_end=True)
    tab = [
        (cx, -0.830, -0.090), (cx, -0.800, -0.092), (cx, -0.786, -0.090),
    ]
    tube_path(mesh, tab, 0.014, 0.004, 6,
              lambda v, u: uv_region('tank', u, v), shin,
              outward=(0, 0, -1), cap_start=True, cap_end=True)


def build_limbs(mesh):
    if CFG['id'] != 'noah':
        from hero_parts_outfit_limbs import build_limbs_outfit
        build_limbs_outfit(mesh)
        return
    for s in (1, -1):
        build_arm(mesh, s)
        build_leg(mesh, s)
    build_pelvis(mesh)
