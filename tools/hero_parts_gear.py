"""Beards, hats, helmets, robot head, skeleton face and face gear (Phase 3)."""
import numpy as np
from hero_mesh import (HEAD, TORSO, uv_region, loft_y, tube_path, ellipsoid, blend)
from hero_cfg import CFG


def hair_uv(region='hair2', u=0.5, v=0.5):
    return uv_region(region, 0.06 + u * 0.88, 0.06 + v * 0.88)


def _ring(mesh, cx, cy, cz, rx, ry, region, rad=0.003, seg=12, axis='x', weights=HEAD):
    """Closed ring of tube in the plane perpendicular to ``axis``."""
    pts = []
    for k in range(seg):
        a = (k / seg) * np.pi * 2
        if axis == 'x':
            pts.append((cx, cy + ry * np.sin(a), cz + rx * np.cos(a)))
        elif axis == 'y':
            pts.append((cx + rx * np.sin(a), cy, cz + ry * np.cos(a)))
        else:
            pts.append((cx + rx * np.sin(a), cy + ry * np.cos(a), cz))
    tube_path(mesh, pts, rad, rad, 5, lambda v, u: uv_region(region, u, v), weights,
              outward=(0, 0, 1) if axis == 'z' else (cx, cy, cz), closed=True,
              cap_start=True, cap_end=True)


def build_beard_geom(mesh):
    style = CFG['beard']
    if style not in ('full', 'goatee'):
        return
    reg = 'hair2'
    def bu(v, u, reg=reg):
        return uv_region(reg, 0.08 + u * 0.84, 0.08 + v * 0.84)

    # moustache: two short wing sections above the lip, never covering it
    for s in (-1, 1):
        pts = [(s * 0.003, 0.5905, 0.1045), (s * 0.015, 0.5915, 0.1030),
               (s * 0.027, 0.5885, 0.1000), (s * 0.033, 0.5825, 0.0955)]
        ws = [0.0052, 0.0060, 0.0052, 0.0034] if style == 'full' else [0.0030, 0.0034, 0.0028, 0.0018]
        ts = [0.0026, 0.0030, 0.0028, 0.0020] if style == 'full' else [0.0015, 0.0017, 0.0015, 0.0010]
        tube_path(mesh, pts, ws, ts, 4, bu, HEAD, outward=(0, 0, 1),
                  cap_start=True, cap_end=True)

    if style == 'goatee':
        ellipsoid(mesh, (0.0, 0.548, 0.093), (0.019, 0.024, 0.010), bu, HEAD, 6, 10)
        return

    # full beard: jawline bands from the sideburns round to a thick chin
    thick = 1.12 if CFG['id'] == 'captain-catastrophe' else 1.0
    for s in (-1, 1):
        pts = [
            (s * 0.081, 0.620, 0.032),
            (s * 0.079, 0.594, 0.062),
            (s * 0.064, 0.563, 0.085),
            (s * 0.038, 0.536, 0.094),
            (s * 0.010, 0.522, 0.090),
        ]
        ws = [w * thick for w in [0.0140, 0.0165, 0.0180, 0.0195, 0.0185]]
        ts = [t * thick for t in [0.0070, 0.0085, 0.0100, 0.0120, 0.0130]]
        tube_path(mesh, pts, ws, ts, 5, bu, HEAD,
                  outward=lambda j, n, p, s=s: (s * 0.8, -0.4, 0.7),
                  cap_start=True, cap_end=True)
        # cheek fill tying the sideburn to the jaw band
        pts2 = [
            (s * 0.075, 0.626, 0.028),
            (s * 0.068, 0.588, 0.062),
        ]
        tube_path(mesh, pts2, [0.012 * thick, 0.016 * thick], [0.006, 0.009], 4, bu, HEAD,
                  outward=(s * 0.9, -0.2, 0.5), cap_start=True, cap_end=True)
    # chin mass under the lower lip
    ellipsoid(mesh, (0.0, 0.528, 0.079), (0.036, 0.020, 0.014 * thick), bu, HEAD, 6, 9)
    # a few extra layered tufts to break the silhouette
    if CFG['id'] != 'captain-catastrophe':
        for s in (-1, 1):
            pts = [(s * 0.048, 0.548, 0.078), (s * 0.042, 0.520, 0.082), (s * 0.030, 0.502, 0.074)]
            tube_path(mesh, pts, [0.012, 0.013, 0.006], [0.008, 0.009, 0.004], 4, bu, HEAD,
                      outward=(s * 0.5, -0.7, 0.5), cap_start=True, cap_end=True)
    else:
        # pirate moustache curls upwards at the tips
        for s in (-1, 1):
            pts = [(s * 0.030, 0.585, 0.099), (s * 0.044, 0.583, 0.093),
                   (s * 0.052, 0.592, 0.088)]
            tube_path(mesh, pts, [0.0045, 0.0040, 0.0022], [0.0032, 0.0030, 0.0018], 4, bu, HEAD,
                      outward=(s * 0.7, 0.3, 0.6), cap_start=True, cap_end=True)


def build_piercings(mesh):
    """Riot Rex: ear rings, eyebrow bar, septum ring and a lip ring."""
    for s in (-1, 1):
        for k, (y, r) in enumerate(((0.606, 0.0110),)):
            _ring(mesh, s * 0.097, y, 0.004, r, r, 'metal', 0.0024, 8, 'x')
    # eyebrow bar on the right brow with ball ends
    tube_path(mesh, [(-0.060, 0.690, 0.098), (-0.040, 0.696, 0.100)], 0.0032, 0.0032, 4,
              lambda v, u: uv_region('metal', u, v), HEAD, outward=(0, 0.4, 1),
              cap_start=True, cap_end=True)
    for x, y in ((-0.062, 0.693), (-0.038, 0.699)):
        ellipsoid(mesh, (x, y, 0.100), (0.0040, 0.0040, 0.0040),
                  lambda v, u: uv_region('metal', u, v), HEAD, 4, 5)
    # septum ring under the nose
    _ring(mesh, 0.0, 0.594, 0.112, 0.0085, 0.0085, 'metal', 0.0022, 10, 'z')
    # lip ring on the left corner
    _ring(mesh, 0.029, 0.558, 0.099, 0.0075, 0.0075, 'metal', 0.0022, 8, 'z')


def build_headbandage(mesh):
    # two overlapping plaster wraps hugging the forehead and crown
    for k, (y, rx, rz, tilt) in enumerate([(0.684, 0.073, 0.084, 0.012),
                                           (0.702, 0.068, 0.078, -0.010)]):
        pts = []
        for i in range(16):
            a = (i / 16) * np.pi * 2
            pts.append((rx * np.sin(a) + 0.003 * np.sin(a * 2 + k),
                        y + tilt * np.cos(a) + 0.003 * np.sin(a * 2),
                        0.002 + rz * np.cos(a)))
        tube_path(mesh, pts, 0.014, 0.007, 4,
                  lambda v, u: uv_region('rib', u, 0.2 + v * 0.35 + k * 0.16),
                  HEAD, outward=lambda j, n, p: (p[0], 0.3, p[2] - 0.002),
                  closed=True, cap_start=True, cap_end=True)
    # knot and two short tails at the back right
    ellipsoid(mesh, (0.056, 0.700, -0.080), (0.016, 0.015, 0.012),
              lambda v, u: uv_region('rib', u, 0.6 + v * 0.2), HEAD, 4, 7)
    for s, dy in ((1, -0.045), (-1, -0.032)):
        pts = [(0.056, 0.700, -0.086), (0.064 + s * 0.012, 0.682, -0.098),
               (0.070 + s * 0.018, 0.664 + dy * 0.1, -0.094)]
        tube_path(mesh, pts, [0.009, 0.010, 0.006], [0.004, 0.0045, 0.003], 4,
                  lambda v, u: uv_region('rib', u, 0.7 + v * 0.25), HEAD,
                  outward=(0.5, 0, -1), cap_start=True, cap_end=True)
    # forehead pad under the wrap
    ellipsoid(mesh, (-0.028, 0.698, 0.079), (0.020, 0.014, 0.008),
              lambda v, u: uv_region('tank', u, 0.3 + v * 0.3), HEAD, 4, 7)


def build_nursecap(mesh):
    # folded white cap perched on the crown over the bun, with a red cross
    rings = [
        {'y': 0.696, 'rx': 0.072, 'rz': 0.077, 'cz': 0.002, 'w': HEAD, 'uv_row': 0.0},
        {'y': 0.716, 'rx': 0.073, 'rz': 0.076, 'cz': 0.000, 'w': HEAD, 'uv_row': 0.35},
        {'y': 0.737, 'rx': 0.061, 'rz': 0.062, 'cz': -0.002, 'w': HEAD, 'uv_row': 0.72},
        {'y': 0.748, 'rx': 0.037, 'rz': 0.038, 'cz': -0.006, 'w': HEAD, 'uv_row': 1.0},
    ]
    loft_y(mesh, rings, 14, lambda u, row, r, i: uv_region('tank', u, row), HEAD,
           cap_bottom=True, cap_top=True)
    # folded brim band
    band = []
    for i in range(14):
        a = (i / 14) * np.pi * 2
        band.append((0.074 * np.sin(a), 0.698 + 0.006 * np.cos(a), 0.002 + 0.079 * np.cos(a)))
    tube_path(mesh, band, 0.007, 0.005, 4,
              lambda v, u: uv_region('rib', u, 0.15 + v * 0.15), HEAD,
              outward=lambda j, n, p: (p[0], 0.2, p[2]), closed=True,
              cap_start=True, cap_end=True)
    # red cross on the front panel
    for pts in ([(-0.012, 0.716, 0.076), (0.012, 0.716, 0.076)],
                [(0.0, 0.702, 0.079), (0.0, 0.731, 0.065)]):
        tube_path(mesh, pts, 0.0042, 0.0030, 4,
                  lambda v, u: uv_region('rib', u, 0.3 + v * 0.4), HEAD,
                  outward=(0, 0.15, 1), cap_start=True, cap_end=True)


def build_heropcap(mesh, color_region='hoodie'):
    # green skull band and a long pointed cap flopping back over the shoulder
    rings = [
        {'y': 0.724, 'rx': 0.100, 'rz': 0.104, 'cz': -0.002, 'w': HEAD, 'uv_row': 0.0},
        {'y': 0.752, 'rx': 0.099, 'rz': 0.101, 'cz': -0.004, 'w': HEAD, 'uv_row': 0.4},
        {'y': 0.774, 'rx': 0.088, 'rz': 0.090, 'cz': -0.006, 'w': HEAD, 'uv_row': 0.8},
        {'y': 0.784, 'rx': 0.056, 'rz': 0.060, 'cz': -0.008, 'w': HEAD, 'uv_row': 1.0},
    ]
    loft_y(mesh, rings, 20, lambda u, row, r, i: uv_region(color_region, u, row * 0.3), HEAD,
           cap_bottom=True, cap_top=True)
    # gold hat band
    band = []
    for i in range(18):
        a = (i / 18) * np.pi * 2
        band.append((0.102 * np.sin(a), 0.730, -0.002 + 0.106 * np.cos(a)))
    tube_path(mesh, band, 0.007, 0.004, 4,
              lambda v, u: uv_region('metal', u, v), HEAD,
              outward=lambda j, n, p: (p[0], 0.1, p[2]), closed=True,
              cap_start=True, cap_end=True)
    # long tail of the cap
    pts = [(0.0, 0.792, -0.010), (0.0, 0.842, -0.050), (0.016, 0.848, -0.115),
           (0.030, 0.800, -0.185), (0.026, 0.724, -0.238), (0.010, 0.648, -0.252)]
    ws = [0.050, 0.050, 0.044, 0.034, 0.022, 0.008]
    ts = [0.046, 0.044, 0.036, 0.028, 0.018, 0.006]
    tube_path(mesh, pts, ws, ts, 9,
              lambda v, u: uv_region(color_region, 0.08 + u * 0.84, 0.05 + v * 0.6),
              HEAD, outward=lambda j, n_, p: (p[0] + 0.1, 0.5 + 0.9 * (j / 5), p[2] - 0.3),
              cap_start=True, cap_end=True)


def build_piratehat(mesh):
    dark = 'dark'
    # low crown, lifted a little so the brow and eyepatch stay readable
    rings = [
        {'y': 0.752, 'rx': 0.130, 'rz': 0.118, 'cz': 0.000, 'w': HEAD, 'uv_row': 0.0},
        {'y': 0.774, 'rx': 0.122, 'rz': 0.112, 'cz': 0.000, 'w': HEAD, 'uv_row': 0.5},
        {'y': 0.800, 'rx': 0.098, 'rz': 0.088, 'cz': 0.000, 'w': HEAD, 'uv_row': 1.0},
    ]
    loft_y(mesh, rings, 12, lambda u, row, r, i: uv_region(dark, u, row), HEAD,
           cap_bottom=True, cap_top=True)
    # gold band round the crown
    band = []
    for i in range(10):
        a = (i / 10) * np.pi * 2
        band.append((0.133 * np.sin(a), 0.758, 0.121 * np.cos(a)))
    tube_path(mesh, band, 0.0075, 0.006, 4,
              lambda v, u: uv_region('metal', u, v), HEAD,
              outward=lambda j, n, p: (p[0], 0.1, p[2]), closed=True,
              cap_start=True, cap_end=True)
    # wide tricorn brim, cocked up at the front and both back corners
    brim = []
    for i in range(12):
        a = (i / 12) * np.pi * 2
        lift = 0.020 * max(0.0, np.cos(a * 3.0) ** 2)
        brim.append((0.168 * np.sin(a), 0.760 + lift, 0.148 * np.cos(a)))
    tube_path(mesh, brim, 0.020, 0.006, 4,
              lambda v, u: uv_region(dark, u, 0.2 + v * 0.2), HEAD,
              outward=lambda j, n, p: (p[0], 0.3, p[2]), closed=True,
              cap_start=True, cap_end=True)
    # upturned flaps: both front corners and the centre of the back
    for pts in ([ (0.010, 0.790, 0.124), (-0.070, 0.812, 0.108), (-0.122, 0.800, 0.074)],
                [ (0.010, 0.790, 0.124), (0.070, 0.812, 0.108), (0.122, 0.800, 0.074)],
                [ (0.0, 0.788, -0.128), (-0.066, 0.816, -0.102), (-0.112, 0.804, -0.050)],
                [ (0.0, 0.788, -0.128), (0.066, 0.816, -0.102), (0.112, 0.804, -0.050)]):
        tube_path(mesh, pts, [0.032, 0.035, 0.024], [0.006, 0.007, 0.005], 4,
                  lambda v, u: uv_region(dark, u, 0.4 + v * 0.3), HEAD,
                  outward=lambda j, n, p: (p[0] * 0.4, 1.0, p[2] * 0.4),
                  cap_start=True, cap_end=True)
    # gold trim along the front edge
    trim = [(-0.142, 0.792, 0.080), (-0.070, 0.810, 0.110), (0.0, 0.822, 0.132),
            (0.070, 0.810, 0.110), (0.142, 0.792, 0.080)]
    tube_path(mesh, trim, 0.0040, 0.0036, 4,
              lambda v, u: uv_region('metal', u, v), HEAD,
              outward=(0, 0.8, 0.6), cap_start=True, cap_end=True)
    # skull-charm button at the front centre
    ellipsoid(mesh, (0.0, 0.798, 0.127), (0.013, 0.013, 0.006),
              lambda v, u: uv_region('metal', u, v), HEAD, 5, 7)
    # red feather plume tucked into the band behind the left corner
    for k, off in enumerate((0.0,)):
        pts = [(0.090 + off, 0.786, -0.060), (0.128 + off, 0.822, -0.082),
               (0.156 + off, 0.800, -0.118), (0.168 + off, 0.748, -0.142)]
        r = [0.010, 0.013, 0.011, 0.003]
        tube_path(mesh, pts, r, [v * 0.55 for v in r], 4,
                  lambda v, u: uv_region('rib', u, 0.2 + v * 0.5), HEAD,
                  outward=(0.5, 0.7, -0.3), cap_start=True, cap_end=True)


def build_helmet(mesh):
    """Full-face motorcycle helmet: lofted shell, smoked visor, vents and stripes."""
    # outer shell from the neck roll up to the crown
    rings = []
    shell = [
        (0.520, 0.098, 0.104, 0.004),
        (0.552, 0.110, 0.118, 0.004),
        (0.592, 0.118, 0.126, 0.004),
        (0.640, 0.121, 0.128, 0.004),
        (0.690, 0.115, 0.120, 0.002),
        (0.728, 0.096, 0.098, 0.000),
        (0.750, 0.062, 0.064, -0.002),
    ]
    for j, (y, rx, rz, cz) in enumerate(shell):
        rings.append({'y': y, 'rx': rx, 'rz': rz, 'cz': cz, 'w': HEAD,
                      'uv_row': j / (len(shell) - 1)})
    loft_y(mesh, rings, 15, lambda u, row, r, i: uv_region('helmet', u, 0.04 + row * 0.92),
           HEAD, cap_bottom=True, cap_top=True, superellipse=0.88)
    # padded neck roll and bottom rim
    roll = [(0.095 * np.sin(a), 0.520, 0.004 + 0.101 * np.cos(a))
            for a in [(i / 12) * np.pi * 2 for i in range(12)]]
    tube_path(mesh, roll, 0.012, 0.010, 4,
              lambda v, u: uv_region('dark', u, 0.3 + v * 0.2), HEAD,
              outward=lambda j, n, p: (p[0], 0.1, p[2] - 0.004), closed=True,
              cap_start=True, cap_end=True)
    # protruding chin bar moulded into the shell, with a dark vent grille
    ellipsoid(mesh, (0.0, 0.548, 0.070), (0.092, 0.046, 0.074),
              lambda v, u: uv_region('helmet', u, 0.55 + v * 0.35), HEAD, 8, 14)
    ellipsoid(mesh, (0.0, 0.545, 0.139), (0.042, 0.013, 0.008),
              lambda v, u: uv_region('dark', u, v), HEAD, 4, 10)
    for sx in (-0.026, -0.009, 0.009, 0.026):
        ellipsoid(mesh, (sx, 0.545, 0.144), (0.0045, 0.011, 0.004),
                  lambda v, u: uv_region('metal', u, v), HEAD, 4, 5)
    # smoked visor band across the eye line
    visor = []
    for k in range(15):
        a = -1.02 + 2.04 * (k / 14)
        visor.append((0.113 * np.sin(a), 0.648 + 0.004 * np.cos(a * 2.0),
                      0.005 + 0.122 * np.cos(a)))
    tube_path(mesh, visor, [0.040 + 0.005 * np.sin(np.pi * k / 14) for k in range(15)],
              0.007, 6, lambda v, u: uv_region('visor', 0.04 + u * 0.92, 0.04 + v * 0.92), HEAD,
              outward=lambda j, n, p: (p[0], 0.12, p[2] + 0.004), cap_start=True, cap_end=True)
    # twin white racing stripes over the crown from brow to nape
    for sx in (-0.016, 0.016):
        stripe = [(sx, 0.724, 0.070), (sx, 0.748, 0.040), (sx, 0.756, 0.000),
                  (sx, 0.746, -0.042), (sx, 0.716, -0.078), (sx, 0.676, -0.104)]
        tube_path(mesh, stripe, [0.009, 0.011, 0.012, 0.011, 0.010, 0.008],
                  0.004, 4, lambda v, u: uv_region('rib', u, 0.2 + v * 0.4), HEAD,
                  outward=lambda j, n, p: (p[0], 1.0, p[2] + 0.02),
                  cap_start=True, cap_end=True)
    # side pivots and rear spoiler
    for s in (-1, 1):
        ellipsoid(mesh, (s * 0.117, 0.648, 0.004), (0.012, 0.024, 0.024),
                  lambda v, u: uv_region('metal', u, v), HEAD, 6, 8)
        ellipsoid(mesh, (s * 0.127, 0.648, 0.004), (0.005, 0.010, 0.010),
                  lambda v, u: uv_region('dark', u, v), HEAD, 4, 6)
        # chin side intake
        ellipsoid(mesh, (s * 0.070, 0.552, 0.096), (0.010, 0.008, 0.014),
                  lambda v, u: uv_region('dark', u, v), HEAD, 4, 6)
    spoiler = [(0.0, 0.674, -0.118), (0.052, 0.680, -0.110), (0.090, 0.676, -0.084)]
    tube_path(mesh, spoiler, [0.011, 0.011, 0.008], [0.007, 0.007, 0.005], 5,
              lambda v, u: uv_region('helmet', u, 0.2 + v * 0.2), HEAD,
              outward=(0, 0.5, -1), cap_start=True, cap_end=True)
    tube_path(mesh, [(-p[0], p[1], p[2]) for p in spoiler],
              [0.011, 0.011, 0.008], [0.007, 0.007, 0.005], 5,
              lambda v, u: uv_region('helmet', u, 0.2 + v * 0.2), HEAD,
              outward=(0, 0.5, -1), cap_start=True, cap_end=True)
    # small sponsor roundel on the right side
    ellipsoid(mesh, (0.118, 0.596, 0.042), (0.006, 0.016, 0.016),
              lambda v, u: uv_region('rib', u, v), HEAD, 5, 8)
    ellipsoid(mesh, (0.120, 0.596, 0.042), (0.005, 0.009, 0.009),
              lambda v, u: uv_region('dark', u, v), HEAD, 4, 6)


def build_robot_head(mesh):
    """Chrome Reaper: plated machine head with seams, sensors and a jaw grille."""
    # main cranium shell
    rings = []
    shell = [
        (0.548, 0.060, 0.066, 0.000),
        (0.572, 0.076, 0.084, 0.000),
        (0.606, 0.086, 0.093, 0.000),
        (0.646, 0.087, 0.094, 0.000),
        (0.690, 0.081, 0.088, -0.002),
        (0.724, 0.062, 0.070, -0.004),
        (0.744, 0.030, 0.036, -0.006),
    ]
    for j, (y, rx, rz, cz) in enumerate(shell):
        rings.append({'y': y, 'rx': rx, 'rz': rz, 'cz': cz, 'w': HEAD,
                      'uv_row': j / (len(shell) - 1)})
    loft_y(mesh, rings, 16, lambda u, row, r, i: uv_region('hoodie', u, 0.05 + row * 0.55),
           HEAD, cap_bottom=True, cap_top=True, superellipse=0.86)
    # light steel face plate bolted onto the front
    ellipsoid(mesh, (0.0, 0.638, 0.062), (0.068, 0.072, 0.032),
              lambda v, u: uv_region('tank', u, 0.1 + v * 0.6), HEAD, 7, 12)
    # heavy brow guard
    ellipsoid(mesh, (0.0, 0.692, 0.086), (0.072, 0.014, 0.022),
              lambda v, u: uv_region('metal', u, v), HEAD, 4, 10)
    # dark eye recesses with glowing sensor lenses
    for s in (-1, 1):
        ellipsoid(mesh, (s * 0.034, 0.656, 0.092), (0.027, 0.016, 0.010),
                  lambda v, u: uv_region('dark', u, v), HEAD, 4, 8)
        ellipsoid(mesh, (s * 0.034, 0.656, 0.098), (0.016, 0.010, 0.006),
                  lambda v, u: uv_region('eyes', u, v), HEAD, 4, 8)
        ellipsoid(mesh, (s * 0.034, 0.656, 0.102), (0.0055, 0.0045, 0.003),
                  lambda v, u: uv_region('eyes', u, v), HEAD, 4, 6)
    # cheek plates and nose ridge
    for s in (-1, 1):
        pts = [(s * 0.060, 0.678, 0.076), (s * 0.062, 0.628, 0.086),
               (s * 0.046, 0.582, 0.082)]
        tube_path(mesh, pts, [0.010, 0.011, 0.010], [0.008, 0.009, 0.008], 5,
                  lambda v, u: uv_region('metal', u, 0.2 + v * 0.4), HEAD,
                  outward=(s * 0.7, -0.1, 0.7), cap_start=True, cap_end=True)
    ellipsoid(mesh, (0.0, 0.626, 0.098), (0.007, 0.022, 0.010),
              lambda v, u: uv_region('metal', u, v), HEAD, 5, 8)
    # jaw block and grille
    ellipsoid(mesh, (0.0, 0.578, 0.068), (0.054, 0.025, 0.028),
              lambda v, u: uv_region('tank', u, 0.55 + v * 0.3), HEAD, 5, 10)
    ellipsoid(mesh, (0.0, 0.581, 0.092), (0.033, 0.013, 0.007),
              lambda v, u: uv_region('dark', u, v), HEAD, 4, 8)
    for sx in (-0.021, -0.007, 0.007, 0.021):
        ellipsoid(mesh, (sx, 0.581, 0.097), (0.0026, 0.0115, 0.0035),
                  lambda v, u: uv_region('metal', u, v), HEAD, 4, 5)
    # side ear discs with dark hubs
    for s in (-1, 1):
        ellipsoid(mesh, (s * 0.087, 0.648, 0.002), (0.012, 0.022, 0.022),
                  lambda v, u: uv_region('metal', u, v), HEAD, 5, 8)
        ellipsoid(mesh, (s * 0.096, 0.648, 0.002), (0.006, 0.011, 0.011),
                  lambda v, u: uv_region('dark', u, v), HEAD, 4, 6)
    # top cooling slots
    for sx in (-0.022, 0.0, 0.022):
        ellipsoid(mesh, (sx, 0.739, -0.014), (0.0045, 0.004, 0.024),
                  lambda v, u: uv_region('dark', u, v), HEAD, 4, 5)
    # panel seams across the face plate
    for s in (-1, 1):
        tube_path(mesh, [(s * 0.050, 0.700, 0.090), (s * 0.064, 0.644, 0.090),
                         (s * 0.050, 0.588, 0.086)], 0.0026, 0.0024, 4,
                  lambda v, u: uv_region('dark', u, v), HEAD,
                  outward=(s * 0.4, 0, 1), cap_start=True, cap_end=True)
    # corner bolts
    for sx, sy in ((0.056, 0.684), (-0.056, 0.684), (0.054, 0.604), (-0.054, 0.604)):
        ellipsoid(mesh, (sx, sy, 0.092 if sy > 0.64 else 0.088), (0.005, 0.005, 0.004),
                  lambda v, u: uv_region('metal', u, v), HEAD, 4, 5)
    # antenna on the right temple with a glowing red tip
    pts = [(0.070, 0.726, -0.008), (0.080, 0.778, -0.014), (0.088, 0.818, -0.018)]
    tube_path(mesh, pts, [0.006, 0.005, 0.004], [0.006, 0.005, 0.004], 4,
              lambda v, u: uv_region('metal', u, v), HEAD, outward=(0.5, 0.2, 0),
              cap_start=True, cap_end=True)
    ellipsoid(mesh, (0.089, 0.822, -0.018), (0.010, 0.010, 0.010),
              lambda v, u: uv_region('rib', u, v), HEAD, 4, 6)


def build_robot_plates(mesh):
    # kept as the public name used by older callers
    build_robot_head(mesh)


def build_skeleton_face(mesh):
    """Bonehead: eye sockets with rims, nasal cavity, cheekbones, teeth and jaw."""
    # dark eye sockets set into the skull with raised orbital rims
    for s in (-1, 1):
        ellipsoid(mesh, (s * 0.034, 0.652, 0.084), (0.021, 0.018, 0.013),
                  lambda v, u: uv_region('dark', u, v), HEAD, 6, 10)
        rim = []
        for k in range(12):
            a = (k / 12) * np.pi * 2
            rim.append((s * 0.034 + 0.0235 * np.sin(a), 0.652 + 0.0205 * np.cos(a),
                        0.0915 - 0.004 * abs(np.sin(a))))
        tube_path(mesh, rim, 0.0044, 0.0040, 5,
                  lambda v, u: uv_region('skin', u, 0.2 + v * 0.4), HEAD,
                  outward=lambda j, n, p, s=s: (p[0] - s * 0.034, p[1] - 0.652, 0.5),
                  closed=True, cap_start=True, cap_end=True)
        # brow ridge
        tube_path(mesh, [(s * 0.010, 0.680, 0.094), (s * 0.040, 0.685, 0.090),
                         (s * 0.068, 0.674, 0.074)],
                  [0.0070, 0.0080, 0.0060], [0.0055, 0.0060, 0.0050], 5,
                  lambda v, u: uv_region('skin', u, 0.25 + v * 0.4), HEAD,
                  outward=(s * 0.35, 0.7, 0.6), cap_start=True, cap_end=True)
        # zygomatic cheekbone arch
        tube_path(mesh, [(s * 0.046, 0.630, 0.084), (s * 0.070, 0.632, 0.060),
                         (s * 0.077, 0.627, 0.030)],
                  [0.0062, 0.0070, 0.0052], [0.0058, 0.0064, 0.0048], 5,
                  lambda v, u: uv_region('skin', u, 0.25 + v * 0.4), HEAD,
                  outward=(s * 0.85, -0.15, 0.45), cap_start=True, cap_end=True)
    # nasal aperture: two dark lobes under a bridge
    ellipsoid(mesh, (0.0, 0.613, 0.089), (0.0095, 0.0150, 0.008),
              lambda v, u: uv_region('dark', u, v), HEAD, 5, 8)
    for s in (-1, 1):
        ellipsoid(mesh, (s * 0.0072, 0.607, 0.090), (0.0062, 0.0085, 0.006),
                  lambda v, u: uv_region('dark', u, v), HEAD, 4, 8)
    # upper jaw
    ellipsoid(mesh, (0.0, 0.590, 0.070), (0.046, 0.022, 0.032),
              lambda v, u: uv_region('skin', u, 0.2 + v * 0.4), HEAD, 6, 12)
    # upper and lower teeth rows curved around the front of the jaw
    for row, (y, n) in enumerate(((0.584, 9), (0.566, 8))):
        for k in range(n):
            t = (k / (n - 1)) * 2 - 1
            x = t * (0.033 if row == 0 else 0.029)
            z = (0.097 if row == 0 else 0.094) - 0.020 * abs(t) ** 1.7
            col = 'metal' if (row == 0 and k == 6) else 'tank'
            ellipsoid(mesh, (x, y, z), (0.0042, 0.0076, 0.0044),
                      lambda v, u, c=col: uv_region(c, u, 0.4 + v * 0.3), HEAD, 4, 6)
    # mandible: U-shaped jawbone from each jaw angle round to the chin
    for s in (-1, 1):
        pts = [(s * 0.074, 0.616, 0.006), (s * 0.073, 0.590, 0.038),
               (s * 0.062, 0.556, 0.072), (s * 0.030, 0.532, 0.089),
               (s * 0.006, 0.528, 0.092)]
        tube_path(mesh, pts, [0.0100, 0.0110, 0.0118, 0.0126, 0.0120],
                  [0.0088, 0.0096, 0.0102, 0.0108, 0.0104], 5,
                  lambda v, u: uv_region('skin', u, 0.2 + v * 0.5), HEAD,
                  outward=(s * 0.6, -0.5, 0.6), cap_start=True, cap_end=True)
    # chin block
    ellipsoid(mesh, (0.0, 0.526, 0.090), (0.024, 0.014, 0.010),
              lambda v, u: uv_region('skin', u, 0.3 + v * 0.4), HEAD, 5, 9)
    # temple hollows are painted; a few cranial sutures are added in the texture
