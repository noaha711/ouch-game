"""Config-driven arms, hands, hands-gear, legs, pelvis and footwear."""
import math
import numpy as np
from hero_mesh import (PELVIS, TORSO, HEAD, ARM_UL, ARM_LL, ARM_UR, ARM_LR,
                       THIGH_L, SHIN_L, THIGH_R, SHIN_R,
                       uv_region, blend, loft_y, loft_z, tube_path, ellipsoid, smoothstep)
from hero_cfg import CFG
from hero_parts_limbs import build_shoe


def arm_bones(side):
    return (ARM_UL, ARM_LL) if side > 0 else (ARM_UR, ARM_LR)


def leg_bones(side):
    return (THIGH_L, SHIN_L) if side > 0 else (THIGH_R, SHIN_R)


def _ring(mesh, cx, y, cz, rx, rz, region, rad=0.007, thick=None, seg=12, weights=ARM_LL):
    pts = [(cx + rx * np.sin(a), y, cz + rz * np.cos(a))
           for a in [(i / seg) * np.pi * 2 for i in range(seg)]]
    tube_path(mesh, pts, rad, thick or rad, 4,
              lambda v, u: uv_region(region, u, v), weights,
              outward=lambda j, n, p: (p[0] - cx, 0.1, p[2] - cz), closed=True,
              cap_start=True, cap_end=True)


def build_arm_outfit(mesh, s):
    upper, lower = arm_bones(s)
    g = CFG['arm']
    sleeve = CFG['sleeve']
    sreg = CFG['sleeve_region']
    creg = CFG['cuff_region']
    cx0 = 0.238 * (0.97 + 0.03 * g)

    if CFG['skeleton']:
        # thin arm bones: humerus, radius/ulna pair, knobby joints and bony hand
        for bone, y0, y1, r0, r1 in ((upper, 0.150, 0.470, 0.017, 0.022),
                                      (lower, -0.150, 0.150, 0.011, 0.016)):
            pts = []
            for k in range(5):
                t = k / 4.0
                pts.append((s * (cx0 - 0.004 * np.sin(np.pi * t)), y0 + (y1 - y0) * t, 0.0))
            rad = [r0 + (r1 - r0) * np.sin(np.pi * k / 4.0) for k in range(5)]
            tube_path(mesh, pts, rad, [r * 0.82 for r in rad], 6,
                      lambda v, u: uv_region('skin', u, 0.2 + v * 0.5), bone,
                      outward=(0, 0, 1), cap_start=True, cap_end=True)
        # elbow and wrist knobs
        for b, y, r in ((upper, 0.140, 0.032), (lower, -0.140, 0.025), (upper, 0.470, 0.030)):
            ellipsoid(mesh, (s * cx0, y, 0.0), (r, r * 0.9, r),
                      lambda v, u: uv_region('skin', u, 0.2 + v * 0.4), b, 6, 9)
        build_hand_outfit(mesh, s, lower, scale=0.78)
        return

    # -------------------------------------------------------------- upper arm
    arm_rad = g
    top_rings = [
        (0.478, 0.170, 0.044, 0.046, [(TORSO, 0.86), (upper, 0.14)]),
        (0.460, 0.188, 0.058, 0.060, [(TORSO, 0.66), (upper, 0.34)]),
        (0.432, 0.198, 0.064, 0.065, [(TORSO, 0.32), (upper, 0.68)]),
        (0.370, 0.214, 0.061, 0.062, [(upper, 1.0)]),
        (0.300, 0.222, 0.057, 0.058, [(upper, 1.0)]),
        (0.220, 0.229, 0.053, 0.054, [(upper, 1.0)]),
        (0.160, 0.234, 0.051, 0.052, [(upper, 0.85), (lower, 0.15)]),
        (0.112, 0.236, 0.050, 0.052, [(lower, 0.55), (upper, 0.45)]),
    ]

    def scaled_rings(lo, hi, grow=0.0, region='skin', shrink=1.0):
        rings = []
        for j, (y, cx, rx, rz, w) in enumerate(top_rings):
            if y < lo - 1e-6 or y > hi + 1e-6:
                continue
            rings.append({'y': y, 'cx': s * cx, 'rx': rx * arm_rad * shrink + grow,
                          'rz': rz * arm_rad * shrink + grow, 'w': w,
                          'uv_row': (y - lo) / max(1e-6, hi - lo)})
        return rings

    if sleeve == 'long' or sleeve == 'cast':
        grow = 0.016 if sleeve != 'cast' else 0.030
        reg = sreg if sleeve != 'cast' else 'hoodie'
        rings = [{'y': 0.494, 'cx': s * 0.156, 'rx': 0.028, 'rz': 0.030,
                  'w': [(TORSO, 0.9), (upper, 0.1)], 'uv_row': 0.0}]
        for j, (y, cx, rx, rz, w) in enumerate(top_rings):
            rings.append({'y': y, 'cx': s * cx, 'rx': rx * arm_rad + grow, 'rz': rz * arm_rad + grow,
                          'w': w, 'uv_row': 0.08 + 0.7 * (j / (len(top_rings) - 1))})
        # ring list bottom -> top for loft_y
        rings = list(reversed(rings))
        loft_y(mesh, rings, 12, lambda u, row, r, i: uv_region(reg, u, row), upper,
               cap_bottom=True, cap_top=True)
        if sleeve == 'cast':
            for y, cx, r in ((0.20, 0.230, 0.082), (0.31, 0.221, 0.085), (0.41, 0.208, 0.088)):
                _ring(mesh, s * cx, y, 0.0, r, r * 0.98, 'rib', 0.008, 0.005, 10, upper)
        elif CFG.get('shoulder_caps'):
            # green tunic cap sleeve over the cream undershirt sleeve
            caps = [{'y': 0.482, 'cx': s * 0.168, 'rx': 0.052, 'rz': 0.054, 'w': upper, 'uv_row': 0.0},
                    {'y': 0.440, 'cx': s * 0.196, 'rx': 0.078, 'rz': 0.080, 'w': upper, 'uv_row': 0.4},
                    {'y': 0.360, 'cx': s * 0.214, 'rx': 0.080, 'rz': 0.081, 'w': upper, 'uv_row': 0.75},
                    {'y': 0.335, 'cx': s * 0.218, 'rx': 0.076, 'rz': 0.077, 'w': upper, 'uv_row': 1.0}]
            loft_y(mesh, list(reversed(caps)), 12,
                   lambda u, row, r, i: uv_region('hoodie', u, row), upper,
                   cap_bottom=False, cap_top=True)
        elif CFG['shoulder_pads']:
            ellipsoid(mesh, (s * 0.205, 0.432, 0.0), (0.082, 0.064, 0.078),
                      lambda v, u: uv_region('hoodie', u, 0.2 + v * 0.3), upper, 7, 12)
            _ring(mesh, s * 0.214, 0.375, 0.0, 0.068, 0.069, 'metal', 0.009, 0.007, 12, upper)
    elif sleeve == 'short' or sleeve == 'none':
        if sleeve == 'short':
            rings = []
            for (y, cx, rx, rz, w) in top_rings[:5]:
                grow = 0.015 + 0.014 * min(1.0, max(0.0, (0.48 - y) / 0.20))
                rings.append({'y': y, 'cx': s * cx, 'rx': rx * arm_rad + grow,
                              'rz': rz * arm_rad + grow, 'w': w,
                              'uv_row': (0.478 - y) / 0.18})
            loft_y(mesh, list(reversed(rings)), 12,
                   lambda u, row, r, i: uv_region(sreg, u, row), upper,
                   cap_bottom=False, cap_top=True)
            # hem band of the short sleeve
            y, cx = 0.300, 0.222
            _ring(mesh, s * cx, y - 0.002, 0.0, (0.057 * arm_rad + 0.030), (0.058 * arm_rad + 0.030),
                  creg, 0.010, 0.007, 12, upper)
        # bare biceps / forearm
        skin_rings = scaled_rings(0.112, 0.320, 0.0, 'skin')
        if sleeve == 'short':
            skin_rings = [r for r in skin_rings if r['y'] <= 0.310]
        else:
            skin_rings = [dict(r, rx=r['rx'] + 0.006, rz=r['rz'] + 0.006) for r in skin_rings]
        if skin_rings:
            for r in skin_rings:
                r['uv_row'] = (r['y'] - 0.112) / 0.208
            loft_y(mesh, list(reversed(skin_rings)), 12,
                   lambda u, row, r, i: uv_region('skin', u, row), upper,
                   cap_bottom=True, cap_top=True)
        if sleeve == 'none' and CFG['robot']:
            ellipsoid(mesh, (s * 0.205, 0.432, 0.0), (0.082, 0.064, 0.078),
                      lambda v, u: uv_region('hoodie', u, 0.2 + v * 0.3), upper, 7, 12)
            _ring(mesh, s * 0.214, 0.375, 0.0, 0.068, 0.069, 'metal', 0.009, 0.007, 12, upper)
    else:
        # fallback: long sleeve
        rings = scaled_rings(0.160, 0.478, 0.014, sreg)
        loft_y(mesh, list(reversed(rings)), 12,
               lambda u, row, r, i: uv_region(sreg, u, row), upper,
               cap_bottom=False, cap_top=True)

    if CFG['shoulder_pads'] and sleeve in ('long', 'cast'):
        ellipsoid(mesh, (s * 0.205, 0.432, 0.0), (0.086, 0.066, 0.080),
                  lambda v, u: uv_region('hoodie', u, 0.2 + v * 0.3), upper, 7, 12)
        _ring(mesh, s * 0.218, 0.376, 0.0, 0.070, 0.071, 'metal', 0.009, 0.007, 12, upper)

    # -------------------------------------------------------------- lower arm
    lower_specs = [
        (0.158, 0.234, 0.051, 0.053),
        (0.112, 0.236, 0.050, 0.052),
        (0.060, 0.237, 0.047, 0.050),
        (0.000, 0.238, 0.043, 0.046),
        (-0.075, 0.239, 0.040, 0.043),
        (-0.108, 0.240, 0.039, 0.042),
        (-0.135, 0.240, 0.039, 0.042),
        (-0.158, 0.240, 0.041, 0.044),
    ]
    if sleeve == 'long' or sleeve == 'cast':
        grow = 0.012 if sleeve != 'cast' else 0.028
        reg = sreg if sleeve != 'cast' else 'hoodie'
        cgrow = 0.018 if sleeve != 'cast' else 0.030
        rings = []
        for j, (y, cx, rx, rz) in enumerate(lower_specs):
            is_cuff = y <= -0.108
            if sleeve == 'cast':
                regj, growj = reg, grow
            elif is_cuff:
                regj, growj = creg, cgrow
            else:
                regj, growj = reg, grow
            if is_cuff and y <= -0.108:
                # cuff is re-painted per ring through the uv region
                pass
            rings.append({'y': y, 'cx': s * cx, 'rx': rx * arm_rad + growj,
                          'rz': rz * arm_rad + growj, 'w': lower, 'reg': regj,
                          'uv_row': (y + 0.158) / 0.316})
        # loft manually so the cuff can use its own atlas region
        idxs = []
        def reg_for(row):
            return 'rib' if (sleeve != 'cast' and row < 0.16) else reg if sleeve != 'cast' else 'hoodie'
        # use ring-specific region by wrapping uvf around row
        loft_y(mesh, rings, 12,
               lambda u, row, r, i: uv_region(r.get('reg', reg), u, row), lower,
               cap_bottom=True, cap_top=True)
        if sleeve == 'cast':
            for y, r in ((-0.095, 0.068), (0.075, 0.076)):
                _ring(mesh, s * 0.238, y, 0.0, r, r * 1.04, 'rib', 0.008, 0.005, 10, lower)
        else:
            # thin cuff line and wrist band
            _ring(mesh, s * 0.240, -0.106, 0.0, 0.039 * arm_rad + 0.023, 0.042 * arm_rad + 0.023,
                  creg, 0.007, 0.005, 12, lower)
    elif sleeve == 'short' or sleeve == 'none':
        shrink = 1.0 if sleeve == 'short' else 1.06
        rings = []
        for j, (y, cx, rx, rz) in enumerate(lower_specs):
            if y > 0.158 or y < -0.158:
                continue
            rings.append({'y': y, 'cx': s * cx, 'rx': rx * arm_rad * shrink,
                          'rz': rz * arm_rad * shrink, 'w': lower,
                          'uv_row': (y + 0.158) / 0.316})
        for r in rings:
            pass
        loft_y(mesh, list(reversed(rings)), 12,
               lambda u, row, r, i: uv_region('skin', u, row), lower,
               cap_bottom=True, cap_top=True)
        if CFG['robot'] and sleeve == 'none':
            # mechanical forearm plate and elbow joint
            _ring(mesh, s * 0.238, 0.120, 0.0, 0.068, 0.070, 'tank', 0.016, 0.012, 12, lower)
            _ring(mesh, s * 0.238, -0.130, 0.0, 0.052, 0.055, 'metal', 0.012, 0.009, 12, lower)
            ellipsoid(mesh, (s * 0.234, 0.160, 0.0), (0.056, 0.050, 0.058),
                      lambda v, u: uv_region('metal', u, 0.2 + v * 0.3), lower, 6, 10)
    else:
        rings = [{'y': y, 'cx': s * cx, 'rx': rx, 'rz': rz, 'w': lower,
                  'uv_row': (y + 0.158) / 0.316} for (y, cx, rx, rz) in reversed(lower_specs)]
        loft_y(mesh, rings, 12, lambda u, row, r, i: uv_region(sreg, u, row), lower,
               cap_bottom=True, cap_top=True)

    # arm bands / wraps / watch / bracelets
    if CFG['arm_bands']:
        for y, reg, r in ((0.335, 'metal', 0.072), (0.240, 'rib', 0.070),
                          (-0.105, 'metal', 0.054), (-0.130, 'rib', 0.056)):
            b = upper if y > 0 else lower
            cx = 0.214 if y > 0.30 else (0.226 if y > 0 else 0.240)
            _ring(mesh, s * cx, y, 0.0, r, r * 1.04, reg, 0.006 if reg == 'metal' else 0.010,
                  0.005 if reg == 'metal' else 0.008, 12, b)
    fid = CFG['id']
    if fid == 'emerald-ace':
        # leather bracers with gold studs over the cream undershirt sleeves
        for y, r in ((-0.030, 0.062), (-0.125, 0.056)):
            _ring(mesh, s * 0.238, y, 0.0, r, r * 1.04, 'rib' if y > -0.10 else 'metal',
                  0.012 if y > -0.10 else 0.010, 0.009 if y > -0.10 else 0.008, 12, lower)
        ellipsoid(mesh, (s * 0.300, -0.035, 0.010), (0.006, 0.010, 0.010),
                  lambda v, u: uv_region('metal', u, v), lower, 4, 6)
    if fid == 'captain-catastrophe':
        # turned-back coat cuffs with gold braid and a button
        _ring(mesh, s * 0.240, -0.110, 0.0, 0.068, 0.072, 'hoodie', 0.018, 0.014, 12, lower)
        ellipsoid(mesh, (s * 0.298, -0.102, 0.014), (0.006, 0.010, 0.010),
                  lambda v, u: uv_region('metal', u, v), lower, 4, 5)
    if fid == 'riot-rex':
        # studded black wristbands on both arms
        _ring(mesh, s * 0.240, -0.118, 0.0, 0.057, 0.061, 'dark', 0.013, 0.010, 10, lower)
        for k in range(2):
            a = -0.40 + 0.80 * k
            ellipsoid(mesh, (s * 0.240 + 0.056 * np.sin(a) * 0.2, -0.118, 0.060 * np.cos(a)),
                      (0.007, 0.007, 0.006), lambda v, u: uv_region('metal', u, v), lower, 4, 5)
    if fid == 'throttle' or CFG['top_style'] == 'racing':
        # race suit armour: shoulder cap, elbow pad, gauntlet cuff
        ellipsoid(mesh, (s * 0.206, 0.432, 0.0), (0.088, 0.070, 0.084),
                  lambda v, u: uv_region('hoodie', u, 0.2 + v * 0.3), upper, 7, 12)
        _ring(mesh, s * 0.214, 0.402, 0.0, 0.076, 0.078, 'rib', 0.008, 0.006, 12, upper)
        ellipsoid(mesh, (s * 0.238, 0.140, 0.004), (0.062, 0.056, 0.064),
                  lambda v, u: uv_region('dark', u, 0.2 + v * 0.3), lower, 6, 10)
        ellipsoid(mesh, (s * 0.294, 0.140, 0.004), (0.010, 0.036, 0.038),
                  lambda v, u: uv_region('rib', u, v), lower, 5, 8)
        _ring(mesh, s * 0.240, -0.100, 0.0, 0.062, 0.066, 'dark', 0.014, 0.011, 12, lower)
        ellipsoid(mesh, (s * 0.240, -0.232, 0.016), (0.028, 0.020, 0.044),
                  lambda v, u: uv_region('rib', u, 0.2 + v * 0.3), lower, 5, 8)
    if CFG['robot']:
        # exposed mechanical joints, armour rings, piston and a forearm glow strip
        ellipsoid(mesh, (s * 0.206, 0.432, 0.0), (0.086, 0.070, 0.084),
                  lambda v, u: uv_region('metal', u, 0.2 + v * 0.4), upper, 6, 10)
        _ring(mesh, s * 0.220, 0.360, 0.0, 0.068, 0.070, 'tank', 0.013, 0.010, 10, upper)
        ellipsoid(mesh, (s * 0.238, 0.140, 0.0), (0.058, 0.052, 0.060),
                  lambda v, u: uv_region('dark', u, v), lower, 5, 8)
        ellipsoid(mesh, (s * 0.286, 0.140, 0.0), (0.012, 0.030, 0.032),
                  lambda v, u: uv_region('metal', u, v), lower, 4, 6)
        _ring(mesh, s * 0.240, 0.040, 0.0, 0.056, 0.060, 'tank', 0.010, 0.008, 10, lower)
        ellipsoid(mesh, (s * 0.240, -0.108, 0.0), (0.048, 0.028, 0.052),
                  lambda v, u: uv_region('dark', u, v), lower, 5, 8)
        ellipsoid(mesh, (s * 0.288, 0.020, 0.0), (0.005, 0.030, 0.010),
                  lambda v, u: uv_region('eyes', u, v), lower, 4, 8)
        tube_path(mesh, [(s * 0.238, 0.074, -0.050), (s * 0.238, 0.180, -0.048)],
                  0.009, 0.009, 5, lambda v, u: uv_region('metal', u, v), lower,
                  outward=(0, 0, -1), cap_start=True, cap_end=True)
    if CFG['tape_wraps'] and s < 0:
        # taped right hand: pale wraps over the forearm and knuckles
        for y, reg, r in ((-0.130, 'rib', 0.061), (-0.155, 'rib', 0.065)):
            _ring(mesh, s * 0.240, y, 0.0, r, r * 1.05, reg, 0.010, 0.007, 12, lower)
    if CFG['arm_sling'] and s > 0:
        # cloth sling loop supporting the cast left arm
        _ring(mesh, s * 0.240, -0.040, 0.0, 0.076, 0.080, 'tank', 0.015, 0.009, 12, lower)
    if CFG['watch'] and s > 0:
        _ring(mesh, s * 0.240, -0.128, 0.0, 0.055, 0.058, 'dark', 0.010, 0.007, 12, lower)
        ellipsoid(mesh, (s * 0.240, -0.128, 0.060), (0.020, 0.020, 0.008),
                  lambda v, u: uv_region('metal', u, v), lower, 5, 9)
        ellipsoid(mesh, (s * 0.240, -0.128, 0.068), (0.013, 0.013, 0.004),
                  lambda v, u: uv_region('tank', u, v), lower, 4, 8)

    build_hand_outfit(mesh, s, lower)

    # held props, weighted to their arm so they fly with the body
    if CFG['briefcase'] and s < 0:
        bx, by = s * 0.286, -0.386
        # structured leather attache: rounded box, lid seam, trim, clasps, handle
        sections = [
            {'z': -0.118, 'cx': bx, 'cy': by, 'rx': 0.034, 'ry': 0.090, 'w': lower, 'uv_row': 0.0},
            {'z': -0.104, 'cx': bx, 'cy': by, 'rx': 0.038, 'ry': 0.098, 'w': lower, 'uv_row': 0.12},
            {'z': 0.104, 'cx': bx, 'cy': by, 'rx': 0.038, 'ry': 0.098, 'w': lower, 'uv_row': 0.88},
            {'z': 0.118, 'cx': bx, 'cy': by, 'rx': 0.034, 'ry': 0.090, 'w': lower, 'uv_row': 1.0},
        ]
        loft_z(mesh, sections, 12, lambda u, row, r, i: uv_region('shoe', u, 0.08 + row * 0.82), lower,
               round_exp=0.62)
        # lid seam across both faces and the top handle mounts
        for xx in (s * 0.325, s * 0.247):
            tube_path(mesh, [(xx, -0.318, -0.112), (xx, -0.318, 0.112)], 0.0026, 0.0022, 4,
                      lambda v, u: uv_region('dark', u, v), lower,
                      outward=(s, 0, 0), cap_start=True, cap_end=True)
        tube_path(mesh, [(s * 0.256, -0.292, 0.000), (s * 0.286, -0.264, 0.000),
                         (s * 0.316, -0.292, 0.000)], 0.010, 0.008, 5,
                  lambda v, u: uv_region('shoe', u, v), lower, outward=(0, 0, 1),
                  cap_start=True, cap_end=True)
        for zz in (-0.070, 0.070):
            # brass clasps on the outer face
            ellipsoid(mesh, (s * 0.325, -0.330, zz), (0.005, 0.016, 0.012),
                      lambda v, u: uv_region('metal', u, v), lower, 5, 8)
        ellipsoid(mesh, (s * 0.325, -0.386, 0.000), (0.005, 0.014, 0.016),
                  lambda v, u: uv_region('metal', u, v), lower, 5, 8)
        # slim document folder peeking out of the lid
        ellipsoid(mesh, (bx, -0.300, 0.050), (0.014, 0.030, 0.070),
                  lambda v, u: uv_region('tank', u, 0.1 + v * 0.3), lower, 4, 8)
    if CFG['clipboard'] and s > 0:
        ellipsoid(mesh, (s * 0.286, -0.352, 0.020), (0.072, 0.104, 0.012),
                  lambda v, u: uv_region('rib', u, 0.1 + v * 0.5), lower, 6, 10)
        ellipsoid(mesh, (s * 0.286, -0.352, 0.030), (0.064, 0.094, 0.006),
                  lambda v, u: uv_region('tank', u, v), lower, 5, 9)
        ellipsoid(mesh, (s * 0.286, -0.262, 0.032), (0.026, 0.014, 0.008),
                  lambda v, u: uv_region('metal', u, v), lower, 5, 8)


def build_hand_outfit(mesh, s, lower, scale=1.0):
    if CFG['skeleton']:
        reg = 'skin'
    elif CFG['gloves']:
        reg = 'tank' if CFG['id'] == 'crash-nurse' else 'dark'
    elif CFG['robot']:
        reg = 'metal'
    elif CFG['top_style'] == 'cast':
        reg = 'skin'
    else:
        reg = 'skin'
    k = scale
    cx = s * 0.241
    wrist = [
        {'y': -0.190, 'cx': cx, 'rx': 0.027 * k, 'rz': 0.032 * k, 'w': lower, 'uv_row': 0.2},
        {'y': -0.165, 'cx': cx, 'rx': 0.026 * k, 'rz': 0.030 * k, 'w': lower, 'uv_row': 0.4},
        {'y': -0.140, 'cx': cx, 'rx': 0.027 * k, 'rz': 0.031 * k, 'w': lower, 'uv_row': 0.6},
    ]
    loft_y(mesh, wrist, 10, lambda u, row, r, i: uv_region(reg, u, 0.25 + row * 0.5),
           lower, cap_bottom=True, cap_top=True)
    palm = [
        {'y': -0.225, 'cx': cx, 'rx': 0.022 * k, 'rz': 0.041 * k, 'w': lower, 'uv_row': 0.85},
        {'y': -0.205, 'cx': cx, 'rx': 0.024 * k, 'rz': 0.043 * k, 'w': lower, 'uv_row': 0.65},
        {'y': -0.180, 'cx': cx, 'rx': 0.0255 * k, 'rz': 0.038 * k, 'w': lower, 'uv_row': 0.45},
        {'y': -0.158, 'cx': cx, 'rx': 0.025 * k, 'rz': 0.032 * k, 'w': lower, 'uv_row': 0.25},
        {'y': -0.145, 'cx': cx, 'rx': 0.023 * k, 'rz': 0.028 * k, 'w': lower, 'uv_row': 0.15},
    ]
    loft_y(mesh, palm, 10, lambda u, row, r, i: uv_region(reg, u, row),
           lower, cap_bottom=True, cap_top=True, superellipse=0.85)
    fingers = [
        (0.036, 0.094, 0.0088), (0.017, 0.104, 0.0090),
        (-0.002, 0.097, 0.0086), (-0.021, 0.077, 0.0076),
    ]
    for z0, length, rad in fingers:
        pts, ws, ts = [], [], []
        for j in range(5):
            t = j / 4.0
            pts.append((s * (0.241 - 0.004 * t - 0.016 * t * t),
                        -0.210 - length * k * t,
                        z0 + 0.010 * t * t))
            r = rad * k * (0.78 + 0.28 * np.sin(np.pi * min(1.0, t * 1.4)) - 0.20 * t)
            ws.append(max(0.0036 if CFG['skeleton'] else 0.0050, r))
            ts.append(max(0.0036 if CFG['skeleton'] else 0.0050, r))
        tube_path(mesh, pts, ws, ts, 6,
                  lambda v, u: uv_region(reg, u, 0.15 + v * 0.55),
                  lower, outward=(0, 0, 1), cap_start=True, cap_end=True)
        if not CFG['gloves'] and not CFG['robot'] and not CFG['skeleton']:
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
    tr = [0.0115 * k, 0.0105 * k, 0.0090 * k, 0.0075 * k]
    tube_path(mesh, thumb_pts, tr, tr, 6,
              lambda v, u: uv_region(reg, u, 0.2 + v * 0.5),
              lower, outward=(0, 0, 1), cap_start=True, cap_end=True)
    if not CFG['gloves'] and not CFG['robot'] and not CFG['skeleton']:
        ellipsoid(mesh, (s * 0.198 - s * 0.005, -0.220, 0.061), (0.0022, 0.0055, 0.0042),
                  lambda v, u: uv_region('nail', u, v), lower, 4, 6)


def _pelvis_specs(grow=0.0, hip=None):
    h = CFG['hip'] if hip is None else hip
    specs = [
        (-0.100, 0.120, 0.072), (-0.085, 0.150, 0.090), (-0.050, 0.160 * h, 0.097),
        (-0.010, 0.157 * h, 0.096), (0.025, 0.152 * h, 0.094), (0.055, 0.146 * h, 0.092),
    ]
    return [(y, rx + grow, rz + grow) for (y, rx, rz) in specs]


def _pelvis_weights(y, x):
    if y < -0.040:
        side = THIGH_L if x >= 0 else THIGH_R
        t = smoothstep(-0.040, -0.120, y) * 0.40 * smoothstep(0.01, 0.08, abs(x))
        return blend((PELVIS, 1.0 - t), (side, t))
    return PELVIS


def _build_skirt(mesh, region, y_bottom, top_y=0.058, top_rx=0.155, top_rz=0.096,
                 flare=0.075, seg=24, weights_fn=None):
    rows = 6
    rings = []
    for j in range(rows):
        t = j / (rows - 1)
        y = top_y + (y_bottom - top_y) * t
        rx = top_rx + flare * (t ** 1.25)
        rz = top_rz + flare * 0.82 * (t ** 1.25)
        rings.append({'y': y, 'rx': rx, 'rz': rz, 'cz': 0.0,
                      'w': PELVIS, 'uv_row': t * 0.85})
    def wfn(x, z, a, y=None):
        return PELVIS
    for r in rings:
        yy = r['y']
        def make_w(px, pz, a, y=yy):
            if y > -0.04:
                return PELVIS
            side = THIGH_L if px >= 0 else THIGH_R
            t = smoothstep(-0.04, -0.34, y) * 0.58 * smoothstep(0.02, 0.14, abs(px))
            return blend((PELVIS, 1.0 - t), (side, t))
        r['wfn'] = make_w
    # rings run top -> bottom: reverse for loft_y (which wants bottom -> top)
    loft_y(mesh, list(reversed(rings)), seg,
           lambda u, row, r, i: uv_region(region, u, 0.08 + row * 0.88), PELVIS,
           cap_bottom=False, cap_top=True, superellipse=0.92)
    # rolled hem
    yb = y_bottom
    rx = top_rx + flare
    rz = top_rz + flare * 0.82
    pts = [(rx * np.sin(a), yb, rz * np.cos(a))
           for a in [(i / seg) * np.pi * 2 for i in range(seg)]]
    tube_path(mesh, pts, 0.008, 0.006, 5,
              lambda v, u: uv_region(region, u, 0.85 + v * 0.1), PELVIS,
              outward=lambda j, n, p: (p[0], 0.1, p[2]), closed=True,
              cap_start=True, cap_end=True)


def _leaf_skirt(mesh):
    # short green base under a ring of overlapping leaf shingles
    rings = []
    for j, (y, rx, rz) in enumerate([(-0.105, 0.176, 0.108), (-0.050, 0.162 * CFG['hip'], 0.102),
                                      (0.050, 0.152 * CFG['hip'], 0.095)]):
        rings.append({'y': y, 'rx': rx, 'rz': rz, 'w': PELVIS, 'uv_row': j / 2})
    loft_y(mesh, rings, 20, lambda u, row, r, i: uv_region('hoodie', u, 0.3 + row * 0.4),
           PELVIS, cap_bottom=False, cap_top=True, superellipse=0.9)
    for k in range(12):
        a = (k / 12) * np.pi * 2 + 0.15
        x = np.sin(a)
        z = np.cos(a)
        reg = 'denim' if k % 2 == 0 else 'hoodie'
        base = np.array([0.158 * x, 0.030 + 0.015 * (k % 3), 0.100 * z])
        mid = np.array([0.192 * x, -0.075, 0.125 * z])
        tip = np.array([0.208 * x, -0.215 - 0.02 * (k % 2), 0.142 * z])
        w = blend((PELVIS, 0.8), (THIGH_L if x > 0 else THIGH_R, 0.2))
        tube_path(mesh, [base, mid, tip], [0.040, 0.046, 0.010], [0.009, 0.008, 0.004], 4,
                  lambda v, u, rg=reg: uv_region(rg, 0.08 + u * 0.84, 0.15 + v * 0.6), PELVIS,
                  outward=(x, 0.35, z), cap_start=True, cap_end=True)
        # central vein on the forward leaves only
        if z > -0.02:
            tube_path(mesh, [base + np.array([x * 0.006, -0.02, z * 0.006]),
                             mid + np.array([x * 0.008, 0.0, z * 0.008]),
                             tip - np.array([0, 0.02, 0])],
                      0.004, 0.003, 4, lambda v, u: uv_region('rib', u, v), PELVIS,
                      outward=(x, 0.3, z), cap_start=True, cap_end=True)


def _coat_tails(mesh):
    reg = 'hoodie'
    spec = [(0.040, 0.170, 0.108, 0.112), (-0.070, 0.188, 0.120, 0.131),
            (-0.200, 0.203, 0.131, 0.147), (-0.350, 0.212, 0.140, 0.160),
            (-0.450, 0.206, 0.140, 0.158)]
    gap = 0.72
    seg = 14
    rows_out = []
    for j, (y, rx, f, b) in enumerate(spec):
        ro, ri = [], []
        for i in range(seg + 1):
            a = gap + (np.pi * 2.0 - 2.0 * gap) * (i / seg)
            x = rx * np.sin(a)
            z = (b if np.cos(a) < 0 else f) * np.cos(a)
            if y < -0.04:
                side = THIGH_L if x >= 0 else THIGH_R
                t = smoothstep(-0.04, -0.34, y) * 0.55 * smoothstep(0.02, 0.14, abs(x))
                w = blend((PELVIS, 1.0 - t), (side, t))
            else:
                w = PELVIS
            wob = 0.005 * np.sin(a * 5 + y * 12)
            ro.append(mesh.add_vert((x + wob * np.sin(a), y, z + wob * np.cos(a)),
                                    uv_region(reg, i / seg, 0.05 + 0.85 * (j / (len(spec) - 1))), w))
        rows_out.append(ro)
    for j in range(len(spec) - 1):
        for i in range(seg):
            mesh.add_quad(rows_out[j][i], rows_out[j][i + 1], rows_out[j + 1][i + 1], rows_out[j + 1][i])
    # front edge rims and hem
    for edge in (0, seg):
        pts = []
        for j, (y, rx, f, b) in enumerate(spec):
            a = gap if edge == 0 else np.pi * 2 - gap
            pts.append((rx * np.sin(a), y, (b if np.cos(a) < 0 else f) * np.cos(a)))
        pts = list(reversed(pts))
        tube_path(mesh, pts, 0.010, 0.006, 4, lambda v, u: uv_region('rib', u, v), PELVIS,
                  outward=lambda j, n, p: (p[0], 0.0, p[2]), cap_start=True, cap_end=True)
    y, rx, f, b = spec[-1]
    hem = []
    for i in range(seg + 1):
        a = gap + (np.pi * 2.0 - 2.0 * gap) * (i / seg)
        x = rx * np.sin(a)
        z = (b if np.cos(a) < 0 else f) * np.cos(a)
        side = THIGH_L if x >= 0 else THIGH_R
        t = smoothstep(-0.04, -0.34, y) * 0.55 * smoothstep(0.02, 0.14, abs(x))
        hem.append((x, y - 0.004, z, blend((PELVIS, 1.0 - t), (side, t))))
    pts = [(h[0], h[1], h[2]) for h in hem]
    wlist = [h[3] for h in hem]
    tube_path(mesh, pts, 0.008, 0.005, 4,
              lambda v, u: uv_region('rib', u, v), wlist, outward=(0, 0, 1),
              cap_start=True, cap_end=True)


def build_pelvis_outfit(mesh):
    if CFG['skeleton']:
        # bony pelvis: flared ilium wings, sacrum, hip sockets and pubic arch
        for s in (-1, 1):
            ellipsoid(mesh, (s * 0.076, 0.012, -0.006), (0.058, 0.046, 0.028),
                      lambda v, u: uv_region('skin', u, 0.2 + v * 0.4), PELVIS, 6, 9)
            ellipsoid(mesh, (s * 0.040, -0.040, -0.050), (0.036, 0.030, 0.022),
                      lambda v, u: uv_region('skin', u, 0.3 + v * 0.3), PELVIS, 5, 8)
            # hip socket rim
            _ring(mesh, s * 0.058, -0.052, 0.006, 0.026, 0.024, 'skin', 0.006, 0.005, 8, PELVIS)
        ellipsoid(mesh, (0.0, -0.004, -0.030), (0.028, 0.046, 0.024),
                  lambda v, u: uv_region('skin', u, 0.2 + v * 0.4), PELVIS, 5, 8)
        # iliac crest tubes at the top
        tube_path(mesh, [(-0.040, 0.030, 0.026), (0.0, 0.042, 0.046), (0.040, 0.030, 0.026)],
                  0.014, 0.009, 4, lambda v, u: uv_region('skin', u, v), PELVIS,
                  outward=(0, 0, 1), cap_start=True, cap_end=True)
        # pubic arch closing the pelvis at the front
        tube_path(mesh, [(-0.052, -0.060, 0.014), (-0.024, -0.072, 0.030), (0.0, -0.076, 0.036),
                         (0.024, -0.072, 0.030), (0.052, -0.060, 0.014)],
                  0.010, 0.007, 4, lambda v, u: uv_region('skin', u, v), PELVIS,
                  outward=(0, 0, 1), cap_start=True, cap_end=True)
        return

    # skin core
    rings = [{'y': y, 'rx': rx, 'rz': rz, 'cz': -0.001 if y < 0.05 else 0.0,
              'w': PELVIS, 'uv_row': (y + 0.100) / 0.155} for (y, rx, rz) in _pelvis_specs()]
    loft_y(mesh, rings, 16, lambda u, row, r, i: uv_region('skin', u, row), PELVIS,
           cap_bottom=True, cap_top=True, superellipse=0.92)
    bottom = CFG['bottom']
    if bottom in ('pants', 'shorts', 'racing', 'cast'):
        pr = 'denim'
        ps = _pelvis_specs(grow=0.012)
        prings = [{'y': y, 'rx': rx, 'rz': rz, 'w': PELVIS, 'wfn': (lambda x, z, a, yy=y: _pelvis_weights(yy, x)),
                   'uv_row': (y + 0.100) / 0.155} for (y, rx, rz) in ps]
        loft_y(mesh, prings, 18, lambda u, row, r, i: uv_region(pr, u, row), PELVIS,
               cap_bottom=True, cap_top=True, superellipse=0.92)
    if bottom == 'dress':
        _build_skirt(mesh, 'hoodie', CFG['skirt_len'], top_y=0.060, top_rx=0.150 * CFG['hip'],
                     top_rz=0.094, flare=0.085)
    elif bottom == 'leafskirt':
        _leaf_skirt(mesh)
    elif bottom == 'skirt':
        _build_skirt(mesh, CFG['skirt_region'] or 'denim', CFG['skirt_len'])
    if CFG['coat_tails']:
        _coat_tails(mesh)

    # waist belt, buckle, pouches
    belt = CFG['belt']
    if belt in ('plain', 'work', 'gold'):
        greg = 'rib' if belt == 'gold' else 'dark' if CFG['id'] in ('nine-to-five', 'riot-rex', 'midnight-mercy') else 'rib'
        pts = [(0.154 * CFG['hip'] * np.sin(a), 0.035, 0.100 * np.cos(a))
               for a in [(i / 22) * np.pi * 2 for i in range(22)]]
        tube_path(mesh, pts, 0.014, 0.010, 5, lambda v, u: uv_region(greg, u, v), PELVIS,
                  outward=lambda j, n, p: (p[0], 0.1, p[2]), closed=True, cap_start=True, cap_end=True)
        ellipsoid(mesh, (0.0, 0.035, 0.103), (0.032, 0.024, 0.010),
                  lambda v, u: uv_region('metal', u, v), PELVIS, 6, 10)
    if belt == 'work':
        for sx, z in ((0.135, 0.030), (-0.135, 0.030), (0.060, -0.096), (-0.070, -0.096)):
            side = sx
            ellipsoid(mesh, (sx, 0.005, z + (0.012 if z > 0 else -0.014)),
                      (0.032, 0.042, 0.026),
                      lambda v, u: uv_region('rib' if CFG['id'] == 'dusty-drifter' else 'dark', u, 0.2 + v * 0.4),
                      PELVIS, 6, 9)
    # hip chain for the punk vest
    if CFG['chain']:
        for k in range(6):
            a = -0.42 * np.pi + 0.84 * np.pi * (k / 5)
            ellipsoid(mesh, (0.155 * np.sin(a), 0.005 - 0.060 * np.cos(a), 0.102 * np.cos(a) + 0.004),
                      (0.0085, 0.0085, 0.0085), lambda v, u: uv_region('metal', u, v), PELVIS, 4, 6)
    # emblem buckle for the pirate and the hero
    if CFG['id'] in ('emerald-ace', 'captain-catastrophe'):
        ellipsoid(mesh, (0.0, 0.036, 0.112), (0.025, 0.025, 0.007),
                  lambda v, u: uv_region('tank', u, v), PELVIS, 5, 8)


def _thigh_specs():
    g = CFG['leg']
    return [
        (-0.515, 0.108, 0.067, 0.069, [(SHIN_L, 0.55), (THIGH_L, 0.45)]),
        (-0.450, 0.107, 0.071, 0.073, [(THIGH_L, 0.86), (SHIN_L, 0.14)]),
        (-0.380, 0.107, 0.078, 0.081, [(THIGH_L, 1.0)]),
        (-0.300, 0.106, 0.086, 0.089, [(THIGH_L, 1.0)]),
        (-0.220, 0.104, 0.092, 0.096, [(THIGH_L, 1.0)]),
        (-0.150, 0.103, 0.095, 0.100, [(THIGH_L, 0.94), (PELVIS, 0.06)]),
        (-0.080, 0.102, 0.093, 0.099, [(THIGH_L, 0.72), (PELVIS, 0.28)]),
        (-0.025, 0.100, 0.088, 0.094, [(THIGH_L, 0.38), (PELVIS, 0.62)]),
    ]


def _shin_specs():
    g = CFG['leg']
    return [
        (-0.855, 0.110, 0.068, 0.070, [(SHIN_L, 1.0)]),
        (-0.830, 0.110, 0.069, 0.071, [(SHIN_L, 1.0)]),
        (-0.760, 0.110, 0.071, 0.074, [(SHIN_L, 1.0)]),
        (-0.680, 0.110, 0.074, 0.077, [(SHIN_L, 1.0)]),
        (-0.620, 0.110, 0.075, 0.078, [(SHIN_L, 1.0)]),
        (-0.560, 0.110, 0.073, 0.076, [(SHIN_L, 1.0)]),
        (-0.500, 0.110, 0.070, 0.072, [(SHIN_L, 0.82), (THIGH_L, 0.18)]),
        (-0.455, 0.110, 0.067, 0.069, [(SHIN_L, 0.48), (THIGH_L, 0.52)]),
    ]


def _leg_weights(w, s):
    out = []
    for b, val in w:
        if b == THIGH_L:
            b = THIGH_L if s > 0 else THIGH_R
        elif b == SHIN_L:
            b = SHIN_L if s > 0 else SHIN_R
        out.append((b, val))
    return out


def _loft_leg(mesh, specs, y_lo, y_hi, s, region, grow=0.0, shrink=1.0, seg=14, cap_bottom=True, cap_top=True):
    g = CFG['leg']
    rings = []
    for (y, cx, rx, rz, w) in reversed(specs):
        if y < y_lo - 1e-6 or y > y_hi + 1e-6:
            continue
        rings.append({'y': y, 'cx': s * cx, 'rx': rx * g * shrink + grow,
                      'rz': rz * g * shrink + grow, 'w': _leg_weights(w, s),
                      'uv_row': (y - y_lo) / max(1e-6, y_hi - y_lo)})
    if len(rings) < 2:
        return
    loft_y(mesh, rings, seg, lambda u, row, r, i: uv_region(region, u, row),
           rings[0]['w'], cap_bottom=cap_bottom, cap_top=cap_top)


def _shaft(mesh, s, shin, y_top, region='shoe', cuff_reg='rib', straps=False):
    cx = s * 0.110
    rings = []
    for j, (y, rx, rz) in enumerate([(-0.845, 0.082, 0.084), (-0.730, 0.081, 0.083),
                                      (-0.615, 0.083, 0.085), (y_top, 0.080, 0.082)]):
        if y > y_top + 1e-6:
            continue
        rings.append({'y': y, 'cx': cx, 'rx': rx, 'rz': rz, 'w': shin,
                      'uv_row': 0.1 + 0.7 * (j / 3)})
    if len(rings) >= 2:
        loft_y(mesh, rings, 12, lambda u, row, r, i: uv_region(region, u, row), shin,
               cap_bottom=True, cap_top=False)
        _ring(mesh, cx, y_top - 0.005, 0.0, 0.086, 0.088, cuff_reg, 0.011, 0.008, 12, shin)
    if straps:
        for y in (y_top - 0.085, y_top - 0.170):
            _ring(mesh, cx, y, 0.0, 0.086, 0.088, 'rib', 0.010, 0.006, 14, shin)
            ellipsoid(mesh, (cx + s * 0.080, y, 0.010), (0.015, 0.020, 0.010),
                      lambda v, u: uv_region('metal', u, v), shin, 5, 8)


def _simple_shoe(mesh, s, shin, kind='office'):
    cx = s * 0.110
    if kind == 'sandals':
        # bare foot on a flat sandal sole with two straps
        foot = [
            {'z': -0.082, 'cx': cx, 'cy': -0.886, 'rx': 0.034, 'ry': 0.034, 'w': shin, 'uv_row': 0.0},
            {'z': -0.045, 'cx': cx, 'cy': -0.874, 'rx': 0.041, 'ry': 0.046, 'w': shin, 'uv_row': 0.2},
            {'z': 0.010, 'cx': cx, 'cy': -0.880, 'rx': 0.047, 'ry': 0.040, 'w': shin, 'uv_row': 0.45},
            {'z': 0.080, 'cx': cx, 'cy': -0.896, 'rx': 0.050, 'ry': 0.026, 'w': shin, 'uv_row': 0.7},
            {'z': 0.150, 'cx': cx, 'cy': -0.910, 'rx': 0.045, 'ry': 0.016, 'w': shin, 'uv_row': 0.9},
            {'z': 0.188, 'cx': cx, 'cy': -0.916, 'rx': 0.026, 'ry': 0.008, 'w': shin, 'uv_row': 1.0},
        ]
        loft_z(mesh, foot, 12, lambda u, row, r, i: uv_region('skin', u, row), shin, round_exp=0.66)
        sole = [
            {'z': -0.092, 'cx': cx, 'cy': -0.935, 'rx': 0.040, 'ry': 0.012, 'w': shin, 'uv_row': 0.0},
            {'z': -0.020, 'cx': cx, 'cy': -0.938, 'rx': 0.052, 'ry': 0.014, 'w': shin, 'uv_row': 0.3},
            {'z': 0.080, 'cx': cx, 'cy': -0.938, 'rx': 0.054, 'ry': 0.014, 'w': shin, 'uv_row': 0.6},
            {'z': 0.170, 'cx': cx, 'cy': -0.936, 'rx': 0.048, 'ry': 0.012, 'w': shin, 'uv_row': 0.85},
            {'z': 0.206, 'cx': cx, 'cy': -0.934, 'rx': 0.028, 'ry': 0.008, 'w': shin, 'uv_row': 1.0},
        ]
        loft_z(mesh, sole, 12, lambda u, row, r, i: uv_region('sole', u, row), shin, round_exp=0.55)
        # straps over the toes and instep
        for z, w in ((0.105, 0.050), (0.030, 0.048)):
            pts = [(cx - w, -0.910 + 0.03 * (1 if z > 0.08 else 0), z),
                   (cx, -0.856 + 0.035 * (1 if z > 0.08 else 0), z + 0.006),
                   (cx + w, -0.910 + 0.03 * (1 if z > 0.08 else 0), z)]
            tube_path(mesh, pts, 0.012, 0.007, 5, lambda v, u: uv_region('shoe', u, v), shin,
                      outward=(0, 1, 0.2), cap_start=True, cap_end=True)
        # toe post
        tube_path(mesh, [(cx, -0.914, 0.135), (cx, -0.878, 0.120)], 0.008, 0.007, 4,
                  lambda v, u: uv_region('shoe', u, v), shin, outward=(0, 1, 0.4),
                  cap_start=True, cap_end=True)
        return
    # sleek office shoe / nurse clog / soft slipper share the same last
    is_slip = kind == 'slippers'
    is_nurse = kind == 'nurse'
    sole_ry = 0.016 if is_nurse else 0.011
    sole = [
        {'z': -0.088, 'cx': cx, 'cy': -0.938, 'rx': 0.034, 'ry': sole_ry, 'w': shin, 'uv_row': 0.0},
        {'z': -0.040, 'cx': cx, 'cy': -0.940, 'rx': 0.042, 'ry': sole_ry + 0.001, 'w': shin, 'uv_row': 0.25},
        {'z': 0.070, 'cx': cx, 'cy': -0.940, 'rx': 0.049, 'ry': sole_ry + 0.001, 'w': shin, 'uv_row': 0.55},
        {'z': 0.160, 'cx': cx, 'cy': -0.938, 'rx': 0.046, 'ry': sole_ry, 'w': shin, 'uv_row': 0.82},
        {'z': 0.196, 'cx': cx, 'cy': -0.936, 'rx': 0.026, 'ry': 0.007, 'w': shin, 'uv_row': 1.0},
    ]
    loft_z(mesh, sole, 12, lambda u, row, r, i: uv_region('sole', u, row), shin, round_exp=0.55)
    fat = 0.048 if is_slip else (0.064 if is_nurse else 0.042)
    upper = [
        {'z': -0.086, 'cx': cx, 'cy': -0.890, 'rx': 0.032, 'ry': fat + 0.004 if is_nurse else (0.048 if is_slip else 0.042), 'w': shin, 'uv_row': 0.0},
        {'z': -0.050, 'cx': cx, 'cy': -0.876, 'rx': 0.040, 'ry': fat + 0.016 if is_nurse else (0.062 if is_slip else 0.056), 'w': shin, 'uv_row': 0.16},
        {'z': 0.006, 'cx': cx, 'cy': -0.876, 'rx': 0.044, 'ry': fat + 0.016 if is_nurse else (0.060 if is_slip else 0.056), 'w': shin, 'uv_row': 0.36},
        {'z': 0.070, 'cx': cx, 'cy': -0.890, 'rx': 0.047, 'ry': fat if is_nurse else (0.044 if is_slip else 0.040), 'w': shin, 'uv_row': 0.58},
        {'z': 0.130, 'cx': cx, 'cy': -0.904, 'rx': 0.045, 'ry': (0.034 if is_nurse else 0.030) if (is_slip or is_nurse) else 0.026, 'w': shin, 'uv_row': 0.78},
        {'z': 0.180, 'cx': cx, 'cy': -0.914, 'rx': 0.033, 'ry': 0.018 if is_nurse else 0.015, 'w': shin, 'uv_row': 0.92},
        {'z': 0.202, 'cx': cx, 'cy': -0.918, 'rx': 0.018, 'ry': 0.007, 'w': shin, 'uv_row': 1.0},
    ]
    reg = 'tank' if (is_slip or is_nurse) else 'shoe'
    loft_z(mesh, upper, 14, lambda u, row, r, i: uv_region(reg, u, row), shin, round_exp=0.70)
    if is_slip:
        # soft cuff around the ankle and a toe seam
        pts = [(cx + 0.052 * np.sin(a), -0.852 + 0.006 * np.cos(a * 2), 0.070 * np.cos(a) - 0.010)
               for a in [(i / 12) * math.pi * 2 for i in range(12)]]
        tube_path(mesh, pts, 0.014, 0.010, 5, lambda v, u: uv_region('rib', u, v), shin,
                  outward=lambda j, n, p: (p[0] - cx, 0.5, p[2]), closed=True,
                  cap_start=True, cap_end=True)
    elif is_nurse:
        # white theatre clog: instep strap, heel strap and red cross on the side
        pts = [(cx + 0.046 * np.sin(a), -0.892 + 0.004 * np.cos(a * 2), 0.050 * np.cos(a) + 0.012)
               for a in [(i / 12) * math.pi * 2 for i in range(12)]]
        tube_path(mesh, pts, 0.011, 0.006, 5, lambda v, u: uv_region('rib', u, v), shin,
                  outward=lambda j, n, p: (p[0] - cx, 0.6, p[2]), closed=True,
                  cap_start=True, cap_end=True)
        pts = [(cx + 0.044 * np.sin(a), -0.866 + 0.010 * np.cos(a * 2), 0.094 + 0.018 * np.cos(a))
               for a in [(i / 10) * math.pi * 2 for i in range(10)]]
        tube_path(mesh, pts, 0.008, 0.006, 4, lambda v, u: uv_region('rib', u, v), shin,
                  outward=(0, 0.5, 0.4), closed=True, cap_start=True, cap_end=True)
        # small red cross patch on the outer side
        for pts in ([(cx + s * 0.050, -0.884, 0.030), (cx + s * 0.050, -0.884, 0.050)],
                    [(cx + s * 0.050, -0.894, 0.040), (cx + s * 0.050, -0.874, 0.040)]):
            tube_path(mesh, pts, 0.0030, 0.0026, 4, lambda v, u: uv_region('rib', u, v), shin,
                      outward=(s, 0, 0), cap_start=True, cap_end=True)
    else:
        # office shoe toe seam and small metal keeper
        tube_path(mesh, [(cx - 0.038, -0.902, 0.132), (cx, -0.910, 0.152), (cx + 0.038, -0.902, 0.132)],
                  0.004, 0.003, 4, lambda v, u: uv_region('dark', u, v), shin,
                  outward=(0, 1, 0.4), cap_start=True, cap_end=True)
        ellipsoid(mesh, (cx, -0.846, 0.060), (0.024, 0.008, 0.014),
                  lambda v, u: uv_region('rib', u, v), shin, 4, 7)


def build_leg_outfit(mesh, s):
    thigh, shin = leg_bones(s)
    cx = s * 0.110
    if CFG['skeleton']:
        # thigh and shin bones with knee and ankle knobs
        for bone, specs, r in ((thigh, [(-0.500, 0.106), (-0.380, 0.106), (-0.240, 0.103), (-0.110, 0.101)], 0.022),
                               (shin, [(-0.840, 0.110), (-0.700, 0.110), (-0.560, 0.110), (-0.470, 0.110)], 0.016)):
            pts, rad = [], []
            for y, x in specs:
                pts.append((s * x, y, 0.0))
                rad.append(r * (0.9 + 0.25 * np.sin(np.pi * (y + 0.85) * 1.6) ** 2))
            tube_path(mesh, pts, rad, [v * 0.85 for v in rad], 6,
                      lambda v, u: uv_region('skin', u, 0.2 + v * 0.5), bone,
                      outward=(0, 0, 1), cap_start=True, cap_end=True)
        for b, y, r in ((thigh, -0.505, 0.034), (shin, -0.470, 0.040), (shin, -0.845, 0.028)):
            ellipsoid(mesh, (cx, y, 0.0), (r, r * 1.15, r),
                      lambda v, u: uv_region('skin', u, 0.2 + v * 0.4), b, 6, 9)
        # bony foot: a short wedge of tarsals and toe bones
        sole = [
            {'z': -0.080, 'cx': cx, 'cy': -0.925, 'rx': 0.030, 'ry': 0.018, 'w': shin, 'uv_row': 0.0},
            {'z': 0.000, 'cx': cx, 'cy': -0.922, 'rx': 0.038, 'ry': 0.022, 'w': shin, 'uv_row': 0.4},
            {'z': 0.090, 'cx': cx, 'cy': -0.928, 'rx': 0.042, 'ry': 0.016, 'w': shin, 'uv_row': 0.75},
            {'z': 0.170, 'cx': cx, 'cy': -0.932, 'rx': 0.034, 'ry': 0.010, 'w': shin, 'uv_row': 1.0},
        ]
        loft_z(mesh, sole, 10, lambda u, row, r, i: uv_region('skin', u, row), shin, round_exp=0.7)
        for k in range(4):
            x = cx - 0.027 + 0.018 * k
            ellipsoid(mesh, (x, -0.930, 0.145 + 0.012 * (1 - abs(k - 1.5) / 1.5)), (0.0085, 0.007, 0.024),
                      lambda v, u: uv_region('skin', u, 0.3 + v * 0.4), shin, 4, 7)
        return

    legs = CFG['legs']
    region = 'denim'
    if legs in ('pants', 'leggings', 'racing', 'cast'):
        grow = 0.022 if legs == 'cast' else 0.010
        _loft_leg(mesh, _thigh_specs(), -0.515, -0.025, s, region, grow=grow, seg=12)
        _loft_leg(mesh, _shin_specs(), -0.855, -0.455, s, region, grow=grow, cap_top=True, seg=12)
        if legs == 'cast':
            for y, rx, rz in ((-0.44, 0.104, 0.107), (-0.30, 0.120, 0.126),
                              (-0.14, 0.122, 0.128), (-0.72, 0.098, 0.100)):
                pts = [(cx + rx * np.sin(a), y, rz * np.cos(a)) for a in [(i / 10) * np.pi * 2 for i in range(10)]]
                b = shin if y < -0.46 else thigh
                tube_path(mesh, pts, 0.008, 0.005, 4, lambda v, u: uv_region('rib', u, v), b,
                          outward=lambda j, n, p: (p[0] - cx, 0.1, p[2]), closed=True,
                          cap_start=True, cap_end=True)
            _ring(mesh, cx, -0.520, 0.0, 0.088, 0.090, 'rib', 0.007, 0.005, 10, shin)
        else:
            # rolled ankle hem
            _ring(mesh, cx, -0.850, 0.0, 0.080, 0.082, 'denim', 0.007, 0.005, 14, shin)
        if legs in ('pants', 'racing', 'leggings'):
            # knee crease seam
            _ring(mesh, cx, -0.478, 0.0, 0.078, 0.081, 'denim', 0.004, 0.004, 12, thigh)
    else:
        # bare legs under shorts / leaf skirt
        _loft_leg(mesh, _thigh_specs(), -0.515, -0.025, s, 'skin', grow=0.0, seg=12)
        _loft_leg(mesh, _shin_specs(), -0.855, -0.455, s, 'skin', grow=0.0, cap_top=True, seg=12)
        bottom = CFG['bottom']
        if bottom == 'shorts':
            # board / courier shorts from the hip to mid-thigh
            rings = []
            for y, cxv, rx, rz, w in [(-0.435, 0.106, 0.088, 0.091, [(thigh, 0.9), (shin, 0.1)]),
                                      (-0.390, 0.106, 0.092, 0.096, [(thigh, 1.0)]),
                                      (-0.300, 0.105, 0.098, 0.102, [(thigh, 1.0)]),
                                      (-0.180, 0.103, 0.104, 0.109, [(thigh, 0.96), (PELVIS, 0.04)]),
                                      (-0.060, 0.102, 0.099, 0.106, [(thigh, 0.72), (PELVIS, 0.28)])]:
                rings.append({'y': y, 'cx': s * cxv, 'rx': rx * CFG['leg'], 'rz': rz * CFG['leg'],
                              'w': _leg_weights(w, s), 'uv_row': (y + 0.435) / 0.375})
            loft_y(mesh, rings, 14, lambda u, row, r, i: uv_region('denim', u, row), thigh,
                   cap_bottom=False, cap_top=True)
            _ring(mesh, s * 0.106, -0.432, 0.0, 0.092 * CFG['leg'], 0.095 * CFG['leg'], 'denim', 0.008, 0.006, 14, thigh)
    if CFG['thigh_strap'] and s < 0:
        _ring(mesh, cx, -0.350, 0.0, 0.083 * CFG['leg'] + 0.008, 0.086 * CFG['leg'] + 0.008, 'dark', 0.013, 0.008, 14, thigh)
        ellipsoid(mesh, (cx - 0.082, -0.350, 0.018), (0.020, 0.026, 0.022),
                  lambda v, u: uv_region('metal', u, v), thigh, 5, 8)
    if CFG['holster'] and s < 0:
        _ring(mesh, cx, -0.330, 0.0, 0.086 * CFG['leg'] + 0.008, 0.089 * CFG['leg'] + 0.008, 'dark', 0.012, 0.008, 14, thigh)
        _ring(mesh, cx, -0.405, 0.0, 0.081 * CFG['leg'] + 0.008, 0.084 * CFG['leg'] + 0.008, 'dark', 0.010, 0.007, 14, thigh)
        ellipsoid(mesh, (cx - 0.090, -0.368, 0.020), (0.034, 0.064, 0.034),
                  lambda v, u: uv_region('rib', u, 0.1 + v * 0.5), thigh, 6, 10)
        ellipsoid(mesh, (cx - 0.090, -0.316, 0.022), (0.020, 0.030, 0.022),
                  lambda v, u: uv_region('dark', u, v), thigh, 5, 8)

    # ----------------------------------------------------- mechanical / gear
    fid = CFG['id']
    if CFG['robot']:
        # hip disc, thigh band, knee joint with cap, plated shin and glow strip
        ellipsoid(mesh, (cx + s * 0.086, -0.050, 0.004), (0.014, 0.036, 0.038),
                  lambda v, u: uv_region('metal', u, v), thigh, 4, 6)
        _ring(mesh, cx, -0.250, 0.0, 0.097, 0.101, 'tank', 0.012, 0.009, 12, thigh)
        ellipsoid(mesh, (cx, -0.472, 0.0), (0.068, 0.052, 0.070),
                  lambda v, u: uv_region('dark', u, v), shin, 5, 8)
        ellipsoid(mesh, (cx, -0.478, 0.056), (0.050, 0.054, 0.038),
                  lambda v, u: uv_region('metal', u, v), shin, 5, 8)
        ellipsoid(mesh, (cx, -0.655, 0.044), (0.056, 0.122, 0.048),
                  lambda v, u: uv_region('tank', u, 0.1 + v * 0.4), shin, 5, 8)
        ellipsoid(mesh, (cx, -0.640, 0.094), (0.008, 0.046, 0.004),
                  lambda v, u: uv_region('eyes', u, v), shin, 4, 6)
        _ring(mesh, cx, -0.818, 0.0, 0.088, 0.090, 'metal', 0.011, 0.008, 10, shin)
    if CFG['top_style'] == 'racing':
        # leather knee pad, knee slider and shin plate
        ellipsoid(mesh, (cx, -0.470, 0.004), (0.064, 0.056, 0.066),
                  lambda v, u: uv_region('dark', u, 0.2 + v * 0.3), thigh, 6, 10)
        ellipsoid(mesh, (cx, -0.486, 0.062), (0.040, 0.032, 0.014),
                  lambda v, u: uv_region('rib', u, v), thigh, 5, 8)
        ellipsoid(mesh, (cx, -0.640, 0.062), (0.046, 0.105, 0.020),
                  lambda v, u: uv_region('rib', u, 0.2 + v * 0.3), shin, 5, 8)
        ellipsoid(mesh, (cx + s * 0.082, -0.610, 0.0), (0.012, 0.040, 0.036),
                  lambda v, u: uv_region('dark', u, v), shin, 5, 8)
    if fid == 'emerald-ace' and CFG['footwear'] == 'boots':
        # folded leather boot cuff with a gold clasp
        _ring(mesh, cx, -0.585, 0.0, 0.094, 0.096, 'rib', 0.018, 0.014, 14, shin)
        ellipsoid(mesh, (cx + s * 0.094, -0.578, 0.010), (0.014, 0.022, 0.018),
                  lambda v, u: uv_region('metal', u, v), shin, 5, 8)
    if fid == 'riot-rex' and CFG['footwear'] == 'boots':
        # buckled combat boots
        for y in (-0.680, -0.790):
            _ring(mesh, cx, y, 0.0, 0.086, 0.089, 'rib', 0.009, 0.007, 10, shin)
            ellipsoid(mesh, (cx + s * 0.084, y, 0.020), (0.010, 0.014, 0.014),
                      lambda v, u: uv_region('metal', u, v), shin, 4, 5)

    # ---------------------------------------------------------------- shoes
    foot = CFG['footwear']
    if foot == 'sneakers':
        build_shoe(mesh, s, shin)
    elif foot == 'boots':
        build_shoe(mesh, s, shin)
        _shaft(mesh, s, shin, -0.590, 'shoe', 'rib', straps=False)
        tube_path(mesh, [(cx - 0.036, -0.900, 0.168), (cx, -0.908, 0.182), (cx + 0.036, -0.900, 0.168)],
                  0.005, 0.004, 4, lambda v, u: uv_region('dark', u, v), shin,
                  outward=(0, 1, 0.4), cap_start=True, cap_end=True)
    elif foot == 'tallboots':
        build_shoe(mesh, s, shin)
        _shaft(mesh, s, shin, -0.505, 'shoe', 'rib', straps=True)
    elif foot == 'racing':
        build_shoe(mesh, s, shin)
        _shaft(mesh, s, shin, -0.690, 'shoe', 'rib', straps=True)
    elif foot == 'office':
        _simple_shoe(mesh, s, shin, 'office')
    elif foot == 'nurse':
        _simple_shoe(mesh, s, shin, 'nurse')
    elif foot == 'sandals':
        _simple_shoe(mesh, s, shin, 'sandals')
    elif foot == 'slippers':
        _simple_shoe(mesh, s, shin, 'slippers')
    else:
        build_shoe(mesh, s, shin)


def build_limbs_outfit(mesh):
    for s in (1, -1):
        build_arm_outfit(mesh, s)
        build_leg_outfit(mesh, s)
    build_pelvis_outfit(mesh)
