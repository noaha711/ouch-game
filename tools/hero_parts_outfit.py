"""Config-driven torsos, outfits and chest gear for the skinned flyers.

One lofted body shell per flyer, then the garment cut its catalog entry asks
for: open jackets and coats, work shirts, tees, vests, the nurse dress, the
plucky hero tunic, the racing suit, a plaster cast or a robot chest plate.
"""
import numpy as np
from hero_mesh import TORSO, HEAD, uv_region, loft_y, loft_z, tube_path, ellipsoid, blend
from hero_cfg import CFG


def torso_specs(grow=0.0, depth=0.0, base=None, y_lo=-0.060, y_hi=0.478):
    chest = CFG['chest']
    waist = CFG['waist']
    specs = base or [
        (-0.055, 0.145, 0.092, 0.096),
        (0.030, 0.150, 0.094, 0.098),
        (0.100, 0.148, 0.096, 0.098),
        (0.180, 0.155, 0.104, 0.103),
        (0.260, 0.166, 0.112, 0.108),
        (0.330, 0.177, 0.115, 0.110),
        (0.390, 0.188, 0.108, 0.106),
        (0.430, 0.195, 0.096, 0.098),
        (0.455, 0.168, 0.082, 0.084),
        (0.472, 0.118, 0.068, 0.070),
    ]
    out = []
    shoulder = CFG['shoulder']
    belly = CFG['belly']
    for y, rx, f, b in specs:
        if y < y_lo - 1e-6 or y > y_hi + 1e-6:
            continue
        ch = np.exp(-((y - 0.30) / 0.13) ** 2)
        wa = np.exp(-((y - 0.04) / 0.11) ** 2)
        sh = np.exp(-((y - 0.435) / 0.070) ** 2)
        be = np.exp(-((y - 0.125) / 0.095) ** 2)
        k = 1.0 + (chest - 1.0) * ch * 0.9 + (waist - 1.0) * wa * 0.85
        k *= 1.0 + (shoulder - 1.0) * sh * 0.95
        k *= 1.0 + (belly - 1.0) * be * 0.90
        out.append((y, rx * k + grow, f * k + depth + (belly - 1.0) * 0.018 * be, b * k + depth))
    if not out:
        out = [(y_lo, 0.15, 0.095, 0.098), (y_hi, 0.14, 0.085, 0.088)]
    return out


def closed_shell(mesh, specs, region, seg=18, superellipse=0.92, cap_bottom=True, cap_top=True, uv_rows=(0.0, 1.0)):
    rings = []
    for j, (y, rx, f, b) in enumerate(specs):
        rings.append({'y': y, 'rx': rx, 'rz': (f + b) * 0.5, 'cz': (f - b) * 0.5,
                      'w': TORSO, 'uv_row': uv_rows[0] + (uv_rows[1] - uv_rows[0]) * (j / max(1, len(specs) - 1))})
    loft_y(mesh, rings, seg, lambda u, row, r, i: uv_region(region, u, row), TORSO,
           cap_bottom=cap_bottom, cap_top=cap_top, superellipse=superellipse)
    return rings


def open_shell(mesh, specs, region, gap=0.25, seg=22, y_range=None):
    """Open-front garment shell wrapping from one front edge round the back.
    ``specs`` are (y, rx, front, back) from which an outer and inner facing
    are lofted so the opening has real cloth thickness."""
    if y_range:
        specs = [s for s in specs if y_range[0] - 1e-6 <= s[0] <= y_range[1] + 1e-6]
    thick = 0.006
    seg = min(seg, 18)
    rows = []
    for j, (y, rx, f, b) in enumerate(specs):
        row = []
        for i in range(seg + 1):
            a = gap + (np.pi * 2.0 - 2.0 * gap) * (i / seg)
            sa, ca = np.sin(a), np.cos(a)
            sa = np.sign(sa) * abs(sa) ** 0.92
            ca = np.sign(ca) * abs(ca) ** 0.92
            depth = (f if ca >= 0 else b)
            wob = 0.0018 * np.sin(y * 46 + a * 3.0) * np.sin(a * 2.0)
            x = (rx + wob) * sa
            z = (depth + wob) * ca
            row.append(mesh.add_vert((x, y, z), uv_region(region, i / seg, 0.04 + 0.88 * (j / max(1, len(specs) - 1))), TORSO))
        rows.append(row)
    for j in range(len(rows) - 1):
        lo, hi = rows[j], rows[j + 1]
        for i in range(seg):
            mesh.add_quad(lo[i], lo[i + 1], hi[i + 1], hi[i])
    # the garment sits over a shirt or bare chest, so no inner facing is needed:
    # the rolled rims below give the front edges their cloth thickness
    for edge in (0, seg):
        pts = []
        for j, (y, rx, f, b) in enumerate(specs):
            a = gap if edge == 0 else np.pi * 2.0 - gap
            sa, ca = np.sin(a), np.cos(a)
            sa = np.sign(sa) * abs(sa) ** 0.92
            ca = np.sign(ca) * abs(ca) ** 0.92
            depth = f if ca >= 0 else b
            pts.append(((rx + 0.002) * sa, y, (depth + 0.002) * ca))
        pts = list(reversed(pts))
        tube_path(mesh, pts, [0.0062] * len(pts), [0.0044] * len(pts), 4,
                  lambda v, u: uv_region('rib', u, v), TORSO,
                  outward=lambda j, n, p: (p[0], 0.0, p[2]), cap_start=True, cap_end=True)
    return specs, rows


def _ring_tube(mesh, y, rx, rz, region, rad=0.006, seg=18, cz=0.0, thick=None):
    pts = [(rx * np.sin(a), y, cz + rz * np.cos(a))
           for a in [(i / seg) * np.pi * 2 for i in range(seg)]]
    tube_path(mesh, pts, rad, thick or rad, 4,
              lambda v, u: uv_region(region, u, v), TORSO,
              outward=lambda j, n, p: (p[0], 0.1, p[2]), closed=True,
              cap_start=True, cap_end=True)


def _front_z(specs, y, x=0.0):
    """Front surface z of a torso profile at height y and lateral offset x."""
    sp = sorted(specs)
    ya = sp[0][0]
    yb = sp[-1][0]
    y = min(yb, max(ya, y))
    for i in range(len(sp) - 1):
        if sp[i][0] <= y <= sp[i + 1][0]:
            a, b = sp[i], sp[i + 1]
            t = (y - a[0]) / ((b[0] - a[0]) or 1)
            rx = a[1] + (b[1] - a[1]) * t
            f = a[2] + (b[2] - a[2]) * t
            bow = np.sqrt(max(0.05, 1 - (x / max(0.04, rx)) ** 2))
            return f * bow
    return sp[-1][2]


def _buttons(mesh, specs, ys, xs=(0.0,), region='metal', r=0.007, offset=0.004):
    for y in ys:
        for x in xs:
            z = _front_z(specs, y, x) + offset
            ellipsoid(mesh, (x, y, z), (r, r, r * 0.45),
                      lambda v, u: uv_region(region, u, 0.2 + v * 0.5), TORSO, 4, 5)


def _collar_band(mesh, region, rad=0.012, y=0.462, rx=0.080, rz=0.064, thick=0.011):
    pts = []
    for k in range(1, 15):
        th = -0.10 * np.pi + 1.20 * np.pi * (k / 15)
        pts.append((rx * np.sin(th), y + 0.010 * np.cos(th), 0.004 + rz * np.cos(th)))
    tube_path(mesh, pts, rad, thick, 5,
              lambda v, u: uv_region(region, u, 0.2 + v * 0.4), TORSO,
              outward=lambda j, n, p: (p[0], 0.25, p[2] + 0.02), cap_start=True, cap_end=True)


def _base_body(mesh, region='skin', grow=0.0, depth=0.0, seg=14):
    closed_shell(mesh, torso_specs(grow=grow, depth=depth), region, seg=seg,
                 cap_bottom=True, cap_top=True)


# ------------------------------------------------------------------ garment cuts

def _shirt(mesh):
    specs = torso_specs(grow=0.011, depth=0.007, y_lo=-0.10)
    closed_shell(mesh, specs, 'hoodie', seg=20)
    # hem band and boxy short-sleeve cuff line live on the limbs; collar here
    _ring_tube(mesh, -0.095, 0.166, 0.101, 'rib', 0.006, cz=0.0)
    # open camp collar: two folded flaps either side of the neck
    for s in (-1, 1):
        pts = [(s * 0.024, 0.470, 0.064), (s * 0.070, 0.452, 0.045), (s * 0.092, 0.418, 0.060),
               (s * 0.050, 0.400, 0.102), (s * 0.020, 0.410, 0.108)]
        tube_path(mesh, pts, [0.014, 0.017, 0.017, 0.014, 0.010], 0.006, 5,
                  lambda v, u: uv_region('rib', u, v), TORSO, outward=(s * 0.25, 0.4, 1),
                  cap_start=True, cap_end=True)
    # button placket down the front
    ppts = [(0.0, y, _front_z(specs, y) + 0.003) for y in (0.43, 0.36, 0.28, 0.20, 0.12, 0.04, -0.04, -0.095)]
    tube_path(mesh, ppts, 0.011, 0.0032, 4, lambda v, u: uv_region('hoodie', u, 0.3 + v * 0.4),
              TORSO, outward=(0, 0, 1), cap_start=True, cap_end=True)
    _buttons(mesh, specs, (0.40, 0.32, 0.24, 0.16, 0.08, 0.00, -0.08), region='metal', r=0.0055, offset=0.007)
    # two chest pockets with flaps (plaid work shirt)
    for s in (-1, 1):
        y = 0.30
        x = s * 0.078
        z = _front_z(specs, y, x) + 0.004
        ellipsoid(mesh, (x, y, z), (0.034, 0.038, 0.006),
                  lambda v, u: uv_region('hoodie', 0.2 + u * 0.5, 0.2 + v * 0.4), TORSO, 5, 8)
        ellipsoid(mesh, (x, y + 0.032, z + 0.002), (0.036, 0.011, 0.006),
                  lambda v, u: uv_region('rib', u, v), TORSO, 4, 7)


def _tee(mesh, crop=False, buttoned=False):
    if crop:
        _base_body(mesh, 'skin', -0.004, -0.004, seg=12)
    ylo = 0.150 if crop else (-0.095 if buttoned else -0.060)
    specs = torso_specs(grow=0.010 if not crop else 0.007, depth=0.006, y_lo=ylo, y_hi=0.478)
    closed_shell(mesh, specs, 'hoodie', seg=20)
    # rolled hem and neck band
    _ring_tube(mesh, ylo, specs[0][1] + 0.002, specs[0][2] + 0.002, 'rib', 0.006 if not crop else 0.007,
               cz=(specs[0][2] - specs[0][3]) * 0.5)
    _ring_tube(mesh, 0.468, 0.074, 0.058, 'rib', 0.009, thick=0.006)
    if buttoned:
        # holiday shirt: camp collar and a row of buttons
        for s in (-1, 1):
            pts = [(s * 0.020, 0.470, 0.062), (s * 0.070, 0.452, 0.050), (s * 0.094, 0.420, 0.062),
                   (s * 0.070, 0.400, 0.102), (s * 0.030, 0.412, 0.108)]
            tube_path(mesh, pts, [0.014, 0.017, 0.017, 0.014, 0.010], 0.006, 5,
                      lambda v, u: uv_region('rib', u, v), TORSO, outward=(s * 0.2, 0.4, 1),
                      cap_start=True, cap_end=True)
        ppts = [(0.0, y, _front_z(specs, y) + 0.003) for y in (0.43, 0.34, 0.25, 0.16, 0.06, -0.04, -0.09)]
        tube_path(mesh, ppts, 0.010, 0.0032, 4, lambda v, u: uv_region('rib', u, 0.2 + v * 0.5),
                  TORSO, outward=(0, 0, 1), cap_start=True, cap_end=True)
        _buttons(mesh, specs, (0.40, 0.31, 0.22, 0.13, 0.03, -0.07), region='metal', r=0.0055, offset=0.007)
    elif crop:
        # halter straps from the neckline over the shoulders
        for s in (-1, 1):
            pts = [(s * 0.060, 0.462, 0.052), (s * 0.078, 0.478, 0.020), (s * 0.082, 0.470, -0.038),
                   (s * 0.070, 0.430, -0.086)]
            tube_path(mesh, pts, 0.009, 0.004, 4, lambda v, u: uv_region('rib', u, v), TORSO,
                      outward=(s * 0.3, 1, 0), cap_start=True, cap_end=True)


def _suit(mesh):
    # white shirt
    shirt_specs = torso_specs(grow=0.009, depth=0.006, y_lo=-0.085)
    closed_shell(mesh, shirt_specs, 'tank', seg=18)
    # folded shirt collar
    for s in (-1, 1):
        pts = [(s * 0.010, 0.476, 0.060), (s * 0.056, 0.470, 0.054), (s * 0.080, 0.438, 0.062),
               (s * 0.044, 0.420, 0.096), (s * 0.010, 0.428, 0.104)]
        tube_path(mesh, pts, [0.013, 0.016, 0.016, 0.013, 0.010], 0.0055, 5,
                  lambda v, u: uv_region('tank', u, 0.3 + v * 0.3), TORSO, outward=(s * 0.2, 0.35, 1),
                  cap_start=True, cap_end=True)
    # red tie: knot + tapered blade down the shirt front
    specs = shirt_specs
    for (y0, y1, w0, w1) in ((0.414, 0.190, 0.010, 0.019),):
        pts = [(0.0, y0, _front_z(specs, y0) + 0.006), (0.0, 0.36, _front_z(specs, 0.36) + 0.007),
               (0.0, 0.29, _front_z(specs, 0.29) + 0.007), (0.0, y1, _front_z(specs, y1) + 0.008)]
        tube_path(mesh, pts, [0.009, 0.013, 0.016, w1], 0.0045, 5,
                  lambda v, u: uv_region('rib', 0.1 + u * 0.8, 0.05 + v * 0.9), TORSO,
                  outward=(0, 0, 1), cap_start=True, cap_end=True)
        ellipsoid(mesh, (0.0, 0.428, _front_z(specs, 0.428) + 0.008), (0.013, 0.015, 0.008),
                  lambda v, u: uv_region('rib', u, v), TORSO, 5, 8)
    # open suit jacket over the shirt
    jspecs = torso_specs(grow=0.020, depth=0.016, y_lo=-0.10)
    open_shell(mesh, jspecs, 'hoodie', gap=0.24, seg=22)
    # peaked lapels framing the tie
    for s in (-1, 1):
        pts = [(s * 0.048, 0.470, 0.060), (s * 0.095, 0.438, 0.050),
               (s * 0.088, 0.360, 0.078), (s * 0.045, 0.300, 0.110),
               (s * 0.020, 0.250, 0.118)]
        tube_path(mesh, pts, [0.015, 0.020, 0.019, 0.015, 0.009], 0.007, 5,
                  lambda v, u: uv_region('rib', u, 0.1 + v * 0.3), TORSO,
                  outward=(s * 0.3, 0.2, 1), cap_start=True, cap_end=True)
    # jacket buttons on the left front and a pocket square
    _buttons(mesh, jspecs, (0.270, 0.200, 0.130), xs=(-0.052,), region='metal', r=0.008, offset=0.006)
    y = 0.325
    ellipsoid(mesh, (0.085, y, _front_z(jspecs, y, 0.085) + 0.006), (0.024, 0.011, 0.005),
              lambda v, u: uv_region('tank', u, v), TORSO, 4, 7)
    # tailored hip pocket flaps and breast pocket welt
    for s in (-1, 1):
        yp = 0.075
        zp = _front_z(jspecs, yp, s * 0.098) + 0.006
        tube_path(mesh, [(s * 0.056, yp + 0.012, zp - 0.003), (s * 0.096, yp + 0.008, zp - 0.014),
                         (s * 0.132, yp - 0.006, zp - 0.030)], 0.008, 0.0045, 4,
                  lambda v, u: uv_region('hoodie', u, 0.2 + v * 0.3), TORSO,
                  outward=(0, 0, 1), cap_start=True, cap_end=True)
    # tie clip across the blade
    yt = 0.255
    zt = _front_z(specs, yt) + 0.012
    tube_path(mesh, [(-0.017, yt, zt), (0.017, yt, zt)], 0.0035, 0.0026, 4,
              lambda v, u: uv_region('metal', u, v), TORSO,
              outward=(0, 0, 1), cap_start=True, cap_end=True)
    # structured shoulder seams
    for s in (-1, 1):
        tube_path(mesh, [(s * 0.120, 0.452, 0.060), (s * 0.158, 0.470, 0.018),
                         (s * 0.150, 0.474, -0.040)], 0.008, 0.0055, 4,
                  lambda v, u: uv_region('hoodie', u, 0.2 + v * 0.2), TORSO,
                  outward=(s * 0.3, 1, 0), cap_start=True, cap_end=True)
    # hem line of the jacket
    _ring_tube(mesh, -0.099, 0.176, 0.111, 'rib', 0.007, cz=0.0)


def _jacket(mesh):
    _base_body(mesh, 'tank', 0.002, 0.001, seg=14)
    # open tan bomber jacket
    jspecs = torso_specs(grow=0.023, depth=0.017, y_lo=-0.075)
    open_shell(mesh, jspecs, 'hoodie', gap=0.255, seg=22)
    # ribbed hem band around the opening
    pts = []
    gap = 0.255
    for i in range(29):
        a = gap + (np.pi * 2 - 2 * gap) * (i / 28)
        sa, ca = np.sin(a), np.cos(a)
        depth = 0.113 if ca >= 0 else 0.112
        pts.append((0.181 * np.sign(sa) * abs(sa) ** 0.92, -0.072, depth * np.sign(ca) * abs(ca) ** 0.92))
    tube_path(mesh, pts, 0.012, 0.009, 5, lambda v, u: uv_region('rib', u, v), TORSO,
              outward=lambda j, n, p: (p[0], 0.1, p[2]), cap_start=True, cap_end=True)
    # cream shearling collar: thick rolled fleece round the neck and lapels
    for s in (-1, 1):
        pts = [(s * 0.006, 0.452, 0.082), (s * 0.060, 0.478, 0.050), (s * 0.092, 0.486, 0.008),
               (s * 0.078, 0.486, -0.055), (s * 0.036, 0.492, -0.080)]
        tube_path(mesh, pts, [0.020, 0.025, 0.028, 0.026, 0.020],
                  [0.020, 0.026, 0.028, 0.025, 0.018], 7,
                  lambda v, u: uv_region('rib', 0.15 + u * 0.6, 0.1 + v * 0.6), TORSO,
                  outward=lambda j, n, p: (p[0], 0.6, p[2]), cap_start=True, cap_end=True)
        # shearling lapel strip down the chest
        pts2 = [(s * 0.052, 0.445, 0.090), (s * 0.060, 0.390, 0.108),
                (s * 0.064, 0.320, 0.118), (s * 0.066, 0.250, 0.118)]
        tube_path(mesh, pts2, [0.017, 0.016, 0.014, 0.010], [0.012, 0.012, 0.010, 0.008], 6,
                  lambda v, u: uv_region('rib', 0.2 + u * 0.5, 0.15 + v * 0.5), TORSO,
                  outward=(s * 0.2, 0, 1), cap_start=True, cap_end=True)
    # zip tape and metal teeth along both opening edges
    for s in (-1, 1):
        zpts = [(s * 0.078, 0.420, 0.094), (s * 0.074, 0.300, 0.113), (s * 0.072, 0.160, 0.111),
                (s * 0.070, 0.020, 0.109), (s * 0.068, -0.065, 0.108)]
        tube_path(mesh, zpts, 0.0042, 0.0030, 4, lambda v, u: uv_region('metal', u, v), TORSO,
                  outward=(0, 0, 1), cap_start=True, cap_end=True)


def _coat(mesh):
    # dark or navy inner shirt/waistcoat
    _base_body(mesh, 'tank', 0.004, 0.003, seg=14)
    cs = torso_specs(grow=0.024, depth=0.018, y_lo=-0.085)
    open_shell(mesh, cs, 'hoodie', gap=0.22, seg=22)
    # high turned collar
    for s in (-1, 1):
        pts = [(s * 0.012, 0.470, 0.074), (s * 0.060, 0.500, 0.046), (s * 0.092, 0.512, 0.000),
               (s * 0.074, 0.508, -0.058), (s * 0.030, 0.500, -0.086)]
        tube_path(mesh, pts, [0.016, 0.021, 0.024, 0.022, 0.016],
                  [0.008, 0.010, 0.011, 0.010, 0.008], 6,
                  lambda v, u: uv_region('hoodie', 0.1 + u * 0.5, 0.1 + v * 0.5), TORSO,
                  outward=lambda j, n, p: (p[0], 0.6, p[2]), cap_start=True, cap_end=True)
        # wide lapel strip
        pts2 = [(s * 0.046, 0.450, 0.086), (s * 0.082, 0.410, 0.094),
                (s * 0.074, 0.340, 0.108), (s * 0.036, 0.280, 0.118)]
        tube_path(mesh, pts2, [0.018, 0.022, 0.020, 0.012], [0.007, 0.008, 0.008, 0.006], 5,
                  lambda v, u: uv_region('rib', u, 0.1 + v * 0.4), TORSO,
                  outward=(s * 0.25, 0.2, 1), cap_start=True, cap_end=True)
    # two columns of brass buttons
    _buttons(mesh, cs, (0.29, 0.20, 0.11, 0.02), xs=(0.058, -0.058), region='metal', r=0.009, offset=0.010)
    if CFG['belt'] == 'gold':
        _ring_tube(mesh, 0.032, 0.172, 0.111, 'rib', 0.014, thick=0.010)
        ellipsoid(mesh, (0.0, 0.032, 0.114), (0.032, 0.024, 0.010),
                  lambda v, u: uv_region('metal', u, v), TORSO, 6, 10)


def _vest(mesh):
    _base_body(mesh, 'skin', 0.001, 0.001, seg=16)
    vs = torso_specs(grow=0.019, depth=0.014, y_lo=-0.072)
    open_shell(mesh, vs, 'hoodie', gap=0.36, seg=22)
    # thick shoulder yokes and studs
    for s in (-1, 1):
        pts = [(s * 0.070, 0.478, 0.030), (s * 0.120, 0.466, 0.010), (s * 0.150, 0.440, -0.018)]
        tube_path(mesh, pts, 0.014, 0.010, 5, lambda v, u: uv_region('hoodie', u, 0.2 + v * 0.2),
                  TORSO, outward=(s * 0.2, 1, 0), cap_start=True, cap_end=True)
        for y in (0.42, 0.35, 0.28, 0.21, 0.14):
            a = 0.36 + 0.10
            x = s * (0.158 * np.sin(a))
            z = 0.105 * np.cos(a)
            ellipsoid(mesh, (x, y, z), (0.007, 0.007, 0.005),
                      lambda v, u: uv_region('metal', u, v), TORSO, 4, 6)
    # back panel seam
    _ring_tube(mesh, -0.070, 0.177, 0.111, 'rib', 0.006)
    if CFG['id'] == 'riot-rex':
        # studded collar, front edge studs and a torn shoulder strap
        for s in (-1, 1):
            pts = [(s * 0.014, 0.474, 0.070), (s * 0.070, 0.468, 0.056), (s * 0.100, 0.436, 0.050)]
            tube_path(mesh, pts, [0.013, 0.015, 0.013], 0.008, 5,
                      lambda v, u: uv_region('rib', u, v), TORSO,
                      outward=(s * 0.2, 0.6, 1), cap_start=True, cap_end=True)
            for y in (0.38, 0.27, 0.16):
                a = 0.36
                x = s * 0.170 * np.sin(a)
                z = _front_z(vs, y, x) + 0.004
                ellipsoid(mesh, (x, y, z), (0.0065, 0.0065, 0.004),
                          lambda v, u: uv_region('metal', u, v), TORSO, 4, 5)
            # shoulder spikes
            for k in range(2):
                sx = s * (0.112 + 0.030 * k)
                sy = 0.478 - 0.010 * k
                sz = 0.024 - 0.016 * k
                tube_path(mesh, [(sx, sy, sz), (sx + s * 0.006, sy + 0.030, sz - 0.004)],
                          [0.007, 0.0015], [0.007, 0.0015], 4,
                          lambda v, u: uv_region('metal', u, v), TORSO,
                          outward=(0, 1, 0.2), cap_start=True, cap_end=True)


def _tunic(mesh):
    cs = torso_specs(grow=0.009, depth=0.006, y_lo=-0.070)
    closed_shell(mesh, cs, 'tank', seg=18)
    # green tunic shell over the cream undershirt, flaring slightly at the hem
    ts = torso_specs(grow=0.019, depth=0.014, y_lo=-0.14)
    ts = [(y, rx + (0.014 if y < 0.05 else 0.0), f + (0.012 if y < 0.05 else 0.0),
           b + (0.010 if y < 0.05 else 0.0)) for (y, rx, f, b) in ts]
    closed_shell(mesh, ts, 'hoodie', seg=20)
    _ring_tube(mesh, -0.138, ts[0][1] + 0.003, ts[0][2] + 0.003, 'rib', 0.008, cz=(ts[0][2] - ts[0][3]) * 0.5)
    # leather belt and gold buckle
    _ring_tube(mesh, 0.040, 0.168, 0.107, 'rib', 0.014, thick=0.009)
    ellipsoid(mesh, (0.0, 0.040, 0.111), (0.032, 0.024, 0.010),
              lambda v, u: uv_region('metal', u, v), TORSO, 6, 10)
    # V-neck trim in gold braid, hem piping and a leather belt pouch
    for s in (-1, 1):
        pts = [(s * 0.070, 0.470, 0.050), (s * 0.048, 0.420, 0.096), (s * 0.014, 0.380, 0.111)]
        tube_path(mesh, pts, 0.008, 0.006, 4, lambda v, u: uv_region('metal', u, v), TORSO,
                  outward=(s * 0.2, 0.2, 1), cap_start=True, cap_end=True)
    _ring_tube(mesh, -0.130, ts[0][1] + 0.004, ts[0][2] + 0.004, 'metal', 0.0045,
               cz=(ts[0][2] - ts[0][3]) * 0.5, seg=12)
    ellipsoid(mesh, (0.115, 0.010, 0.088), (0.030, 0.036, 0.020),
              lambda v, u: uv_region('rib', u, 0.2 + v * 0.4), TORSO, 5, 8)
    ellipsoid(mesh, (0.115, 0.040, 0.090), (0.030, 0.010, 0.020),
              lambda v, u: uv_region('metal', u, v), TORSO, 4, 7)


def _dress(mesh):
    ds = torso_specs(grow=0.015, depth=0.011, y_lo=-0.070)
    # cinched waist for the dress
    ds = [(y, rx * (1 - 0.10 * np.exp(-((y - 0.03) / 0.09) ** 2)), f, b) for (y, rx, f, b) in ds]
    closed_shell(mesh, ds, 'hoodie', seg=20)
    # rounded white collar, rolled hem, buttons and red-cross pocket
    for s in (-1, 1):
        pts = [(s * 0.006, 0.472, 0.072), (s * 0.062, 0.462, 0.050), (s * 0.096, 0.440, 0.048),
               (s * 0.070, 0.416, 0.094), (s * 0.012, 0.426, 0.108)]
        tube_path(mesh, pts, [0.017, 0.021, 0.022, 0.019, 0.014], 0.008, 6,
                  lambda v, u: uv_region('tank', u, 0.2 + v * 0.3), TORSO, outward=(s * 0.25, 0.35, 1),
                  cap_start=True, cap_end=True)
    ppts = [(0.0, y, _front_z(ds, y) + 0.004) for y in (0.36, 0.28, 0.20, 0.12, 0.04, -0.03, -0.065)]
    tube_path(mesh, ppts, 0.010, 0.0032, 4, lambda v, u: uv_region('hoodie', u, 0.3 + v * 0.4),
              TORSO, outward=(0, 0, 1), cap_start=True, cap_end=True)
    _buttons(mesh, ds, (0.33, 0.25, 0.17, 0.09, 0.01), region='tank', r=0.006, offset=0.007)
    # chest pocket with a red cross
    y = 0.285
    x = 0.072
    z = _front_z(ds, y, x) + 0.007
    ellipsoid(mesh, (x, y, z), (0.030, 0.030, 0.005),
              lambda v, u: uv_region('tank', u, v), TORSO, 5, 8)
    for pts in ([(x - 0.013, y, z + 0.006), (x + 0.013, y, z + 0.006)],
                [(x, y - 0.013, z + 0.006), (x, y + 0.013, z + 0.006)]):
        tube_path(mesh, pts, 0.0040, 0.0025, 4, lambda v, u: uv_region('rib', u, v), TORSO,
                  outward=(0, 0, 1), cap_start=True, cap_end=True)


def _robot_torso(mesh):
    # dark machinery core
    closed_shell(mesh, torso_specs(grow=-0.010, depth=-0.008, y_lo=-0.060, y_hi=0.470), 'dark', seg=14)
    # layered blue-grey chest and back armour plates
    ps = torso_specs(grow=0.016, depth=0.012, y_lo=0.150, y_hi=0.468)
    closed_shell(mesh, ps, 'hoodie', seg=18, uv_rows=(0.1, 0.55))
    # abdominal segments separated by dark joints
    for y in (0.070, -0.010):
        _ring_tube(mesh, y, 0.160, 0.104, 'tank', 0.018, thick=0.012)
        _ring_tube(mesh, y + 0.036, 0.158, 0.102, 'dark', 0.006, thick=0.006)
    _ring_tube(mesh, -0.055, 0.166, 0.108, 'rib', 0.012, thick=0.010)
    # raised collar ring and shoulder yokes
    _ring_tube(mesh, 0.466, 0.094, 0.078, 'metal', 0.016, thick=0.014)
    for s in (-1, 1):
        pts = [(s * 0.070, 0.474, 0.040), (s * 0.130, 0.474, 0.008), (s * 0.176, 0.432, -0.012)]
        tube_path(mesh, pts, 0.026, 0.018, 5, lambda v, u: uv_region('hoodie', u, 0.3 + v * 0.3),
                  TORSO, outward=(s * 0.2, 1, 0), cap_start=True, cap_end=True)
        # pauldron bolts
        for k, (bx, by, bz) in enumerate(((s * 0.150, 0.486, 0.014), (s * 0.178, 0.452, -0.022))):
            ellipsoid(mesh, (bx, by, bz), (0.006, 0.006, 0.006),
                      lambda v, u: uv_region('metal', u, v), TORSO, 4, 6)
    # chest plate seam channels and corner bolts
    for sx in (-0.072, 0.072):
        tube_path(mesh, [(sx, 0.440, _front_z(ps, 0.440, sx) + 0.007),
                         (sx, 0.360, _front_z(ps, 0.360, sx) + 0.007),
                         (sx, 0.250, _front_z(ps, 0.250, sx) + 0.007),
                         (sx * 0.82, 0.175, _front_z(ps, 0.175, sx * 0.82) + 0.007)],
                  0.0042, 0.0034, 4, lambda v, u: uv_region('dark', u, v), TORSO,
                  outward=(0, 0, 1), cap_start=True, cap_end=True)
    # glowing power core in a machined bezel
    ellipsoid(mesh, (0.0, 0.335, 0.118), (0.048, 0.048, 0.012),
              lambda v, u: uv_region('metal', u, v), TORSO, 6, 12)
    ellipsoid(mesh, (0.0, 0.335, 0.124), (0.038, 0.038, 0.010),
              lambda v, u: uv_region('dark', u, v), TORSO, 5, 10)
    ellipsoid(mesh, (0.0, 0.335, 0.130), (0.027, 0.027, 0.009),
              lambda v, u: uv_region('eyes', u, v), TORSO, 5, 10)
    # glowing chest vents beside the core
    for s in (-1, 1):
        for y in (0.385, 0.285):
            zc = _front_z(ps, y, s * 0.098)
            ellipsoid(mesh, (s * 0.098, y, zc + 0.006), (0.016, 0.006, 0.004),
                      lambda v, u: uv_region('eyes', u, 0.2 + v * 0.3), TORSO, 4, 6)
        for y in (0.435, 0.325, 0.215):
            ellipsoid(mesh, (s * 0.108, y, _front_z(ps, y, s * 0.108) + 0.006), (0.007, 0.007, 0.005),
                      lambda v, u: uv_region('metal', u, v), TORSO, 4, 5)
    # rear power pack with glowing slits and exhaust pipes
    ellipsoid(mesh, (0.0, 0.345, -0.146), (0.108, 0.128, 0.050),
              lambda v, u: uv_region('tank', u, 0.1 + v * 0.6), TORSO, 6, 10)
    for k in range(3):
        ellipsoid(mesh, (0.0, 0.395 - 0.048 * k, -0.196), (0.058, 0.008, 0.006),
                  lambda v, u: uv_region('eyes', u, v), TORSO, 4, 6)
    for s in (-1, 1):
        tube_path(mesh, [(s * 0.070, 0.460, -0.128), (s * 0.084, 0.500, -0.142),
                         (s * 0.090, 0.532, -0.150)], 0.012, 0.010, 5,
                  lambda v, u: uv_region('metal', u, v), TORSO,
                  outward=(s * 0.3, 0.4, -1), cap_start=True, cap_end=True)


def _racing(mesh):
    rs = torso_specs(grow=0.012, depth=0.008, y_lo=-0.095)
    closed_shell(mesh, rs, 'hoodie', seg=20)
    # white high collar and waist band
    _ring_tube(mesh, 0.470, 0.086, 0.068, 'rib', 0.018, thick=0.012)
    _ring_tube(mesh, -0.090, 0.168, 0.104, 'rib', 0.012, thick=0.008)
    # front zip line with pull
    zpts = [(0.0, y, _front_z(rs, y) + 0.004) for y in (0.44, 0.34, 0.24, 0.14, 0.04, -0.06, -0.095)]
    tube_path(mesh, zpts, 0.007, 0.004, 4, lambda v, u: uv_region('dark', u, v), TORSO,
              outward=(0, 0, 1), cap_start=True, cap_end=True)
    ellipsoid(mesh, (0.0, 0.40, _front_z(rs, 0.40) + 0.010), (0.008, 0.014, 0.005),
              lambda v, u: uv_region('metal', u, v), TORSO, 4, 6)
    # chest sponsor patches
    for sx, y in ((-0.072, 0.32), (0.078, 0.34), (0.0, 0.25)):
        z = _front_z(rs, y, sx) + 0.006
        ellipsoid(mesh, (sx, y, z), (0.032, 0.018, 0.004),
                  lambda v, u: uv_region('rib', u, v), TORSO, 4, 7)
        tube_path(mesh, [(sx - 0.018, y, z + 0.006), (sx + 0.018, y, z + 0.006)], 0.005, 0.002, 3,
                  lambda v, u: uv_region('dark', u, v), TORSO, outward=(0, 0, 1),
                  cap_start=True, cap_end=True)


def _cast_spec_at(specs, y):
    sp = sorted(specs)
    if y <= sp[0][0]:
        return sp[0]
    if y >= sp[-1][0]:
        return sp[-1]
    for i in range(len(sp) - 1):
        if sp[i][0] <= y <= sp[i + 1][0]:
            a, b = sp[i], sp[i + 1]
            t = (y - a[0]) / ((b[0] - a[0]) or 1)
            return tuple(a[j] + (b[j] - a[j]) * t for j in range(4))
    return sp[-1]


def _cast(mesh):
    cs = torso_specs(grow=0.026, depth=0.020, y_lo=-0.050)
    closed_shell(mesh, cs, 'hoodie', seg=16)
    # overlapping plaster wrap ridges hugging the cast shell
    for y in (0.40, 0.26, 0.12, -0.04):
        yy, rx, f, b = _cast_spec_at(cs, y)
        _ring_tube(mesh, y, rx + 0.001, (f + b) * 0.5 + 0.001, 'rib', 0.008,
                   thick=0.005, cz=(f - b) * 0.5, seg=12)
    # rough shoulder caps fixed in the cast
    for s in (-1, 1):
        ellipsoid(mesh, (s * 0.182, 0.418, 0.004), (0.050, 0.045, 0.064),
                  lambda v, u: uv_region('hoodie', u, 0.1 + v * 0.3), TORSO, 5, 8)
        ellipsoid(mesh, (s * 0.188, 0.454, 0.004), (0.038, 0.020, 0.050),
                  lambda v, u: uv_region('rib', u, 0.1 + v * 0.2), TORSO, 4, 6)
    # neck opening rim of the cast and pale hospital gown fold over the chest
    _ring_tube(mesh, 0.468, 0.088, 0.072, 'tank', 0.014, thick=0.010)
    _ring_tube(mesh, 0.476, 0.098, 0.082, 'rib', 0.008, thick=0.006)
    ellipsoid(mesh, (0.0, 0.31, 0.126), (0.058, 0.072, 0.008),
              lambda v, u: uv_region('tank', u, 0.2 + v * 0.5), TORSO, 5, 8)
    # neckline cast edge and waist lip
    yy, rx, f, b = _cast_spec_at(cs, -0.046)
    _ring_tube(mesh, -0.046, rx + 0.001, (f + b) * 0.5 + 0.001, 'rib', 0.008,
               thick=0.005, cz=(f - b) * 0.5, seg=14)


def _skeleton_torso(mesh):
    bone = 'skin'
    # spine: stacked vertebrae from pelvis to skull
    for k in range(10):
        y = -0.02 + 0.050 * k
        r = 0.022 - 0.002 * (k % 3)
        ellipsoid(mesh, (0.0, y, -0.035 - 0.010 * np.sin(k * 0.7)), (r, 0.017, r * 0.9),
                  lambda v, u: uv_region(bone, u, 0.2 + v * 0.4), TORSO, 5, 7)
    # ribcage: five pairs of curved ribs sloping down from the spine to the sternum
    for k in range(5):
        y = 0.140 + 0.060 * k
        rx = 0.150 - 0.009 * k
        rz = 0.102 - 0.006 * k
        for s in (-1, 1):
            pts = []
            for j in range(6):
                a = 2.62 - (2.57 * j / 5)
                pts.append((s * rx * np.sin(a), y + 0.022 * (0.35 - np.cos(a)),
                            -0.020 + rz * np.cos(a)))
            tube_path(mesh, pts, 0.011, 0.008, 5, lambda v, u: uv_region(bone, u, 0.15 + v * 0.5),
                      TORSO, outward=lambda j, n, p: (p[0], 0.3, p[2]), cap_start=True, cap_end=True)
    # sternum plate
    pts = [(0.0, 0.500, 0.086), (0.0, 0.420, 0.102), (0.0, 0.330, 0.105), (0.024, 0.285, 0.100)]
    tube_path(mesh, pts, [0.016, 0.020, 0.018, 0.010], [0.008, 0.008, 0.008, 0.006], 5,
              lambda v, u: uv_region(bone, u, 0.2 + v * 0.5), TORSO, outward=(0, 0, 1),
              cap_start=True, cap_end=True)
    # collarbones
    for s in (-1, 1):
        tube_path(mesh, [(0.010, 0.490, 0.078), (s * 0.070, 0.494, 0.060), (s * 0.130, 0.486, 0.020)],
                  0.011, 0.008, 5, lambda v, u: uv_region(bone, u, v), TORSO,
                  outward=(s * 0.2, 1, 0.4), cap_start=True, cap_end=True)
        # scapula plates on the back
        ellipsoid(mesh, (s * 0.074, 0.394, -0.082), (0.042, 0.052, 0.014),
                  lambda v, u: uv_region(bone, u, 0.3 + v * 0.3), TORSO, 5, 8)
    # humorous bow tie: two wedges and a knot
    for s in (-1, 1):
        ellipsoid(mesh, (s * 0.036, 0.470, 0.086), (0.038, 0.022, 0.010),
                  lambda v, u: uv_region('rib', u, v), TORSO, 6, 10)
    ellipsoid(mesh, (0.0, 0.470, 0.093), (0.012, 0.013, 0.011),
              lambda v, u: uv_region('rib', u, v), TORSO, 5, 8)


def build_torso_outfit(mesh):
    style = CFG['top_style']
    if style == 'shirt':
        _shirt(mesh)
    elif style == 'suit':
        _suit(mesh)
    elif style == 'tee' or style == 'crop':
        _tee(mesh, crop=(style == 'crop'), buttoned=(CFG['id'] == 'vacation-disaster'))
    elif style == 'jacket':
        _jacket(mesh)
    elif style == 'coat':
        _coat(mesh)
    elif style == 'vest':
        _vest(mesh)
    elif style == 'tunic':
        _tunic(mesh)
    elif style == 'dress':
        _dress(mesh)
    elif style == 'robot':
        _robot_torso(mesh)
    elif style == 'racing':
        _racing(mesh)
    elif style == 'cast':
        _cast(mesh)
    elif style == 'skeleton':
        _skeleton_torso(mesh)
    else:
        _tee(mesh)
    build_torso_gear(mesh)


def build_torso_gear(mesh):
    specs = torso_specs(grow=0.024, depth=0.018, y_lo=-0.080)
    if CFG['backpack']:
        reg = CFG['backpack_region']
        ellipsoid(mesh, (0.0, 0.310, -0.158), (0.122, 0.150, 0.068),
                  lambda v, u: uv_region(reg, 0.05 + u * 0.9, 0.1 + v * 0.75), TORSO, 7, 11)
        # flap and buckle
        ellipsoid(mesh, (0.0, 0.382, -0.170), (0.110, 0.080, 0.060),
                  lambda v, u: uv_region(reg, 0.05 + u * 0.9, 0.05 + v * 0.45), TORSO, 6, 9)
        ellipsoid(mesh, (0.0, 0.352, -0.226), (0.020, 0.020, 0.010),
                  lambda v, u: uv_region('metal', u, v), TORSO, 5, 8)
        # shoulder straps running over the front
        for s in (-1, 1):
            pts = [(s * 0.085, 0.470, -0.070), (s * 0.100, 0.478, 0.010),
                   (s * 0.110, 0.360, 0.108), (s * 0.112, 0.220, 0.106),
                   (s * 0.110, 0.120, 0.100)]
            tube_path(mesh, pts, [0.013, 0.014, 0.014, 0.012, 0.010], 0.006, 5,
                      lambda v, u: uv_region(reg, 0.2 + u * 0.5, 0.2 + v * 0.4), TORSO,
                      outward=lambda j, n, p: (p[0], 0.3, abs(p[2])), cap_start=True, cap_end=True)
    if CFG['chest_strap']:
        pts = [(-0.128, 0.462, 0.036), (-0.060, 0.420, 0.101), (0.020, 0.320, 0.118),
               (0.092, 0.210, 0.115), (0.142, 0.120, 0.082)]
        tube_path(mesh, pts, 0.013, 0.005, 5, lambda v, u: uv_region('rib', u, v), TORSO,
                  outward=(0, 0, 1), cap_start=True, cap_end=True)
        ellipsoid(mesh, (0.028, 0.293, 0.123), (0.020, 0.024, 0.008),
                  lambda v, u: uv_region('metal', u, v), TORSO, 5, 8)
    if CFG['sword_shield']:
        # round hero shield on the back with a silver rim and blue boss
        ellipsoid(mesh, (0.0, 0.330, -0.146), (0.125, 0.145, 0.030),
                  lambda v, u: uv_region('metal', u, v), TORSO, 8, 16)
        ellipsoid(mesh, (0.0, 0.330, -0.162), (0.104, 0.124, 0.026),
                  lambda v, u: uv_region('tank', u, v), TORSO, 8, 14)
        ellipsoid(mesh, (0.0, 0.330, -0.178), (0.040, 0.050, 0.018),
                  lambda v, u: uv_region('metal', u, v), TORSO, 6, 10)
        tube_path(mesh, [(0.0, 0.215, -0.172), (0.0, 0.445, -0.172)], 0.013, 0.007, 5,
                  lambda v, u: uv_region('metal', u, v), TORSO, outward=(0, 0, -1),
                  cap_start=True, cap_end=True)
        # sword slung diagonally behind the shield: blade, guard, grip
        pts = [(-0.110, 0.500, -0.130), (-0.030, 0.560, -0.132), (0.075, 0.660, -0.120),
               (0.158, 0.742, -0.108)]
        tube_path(mesh, pts, [0.020, 0.018, 0.015, 0.008], [0.006, 0.006, 0.005, 0.003], 5,
                  lambda v, u: uv_region('metal', u, 0.2 + v * 0.5), TORSO,
                  outward=(0, 0.2, -1), cap_start=True, cap_end=True)
        tube_path(mesh, [(-0.092, 0.530, -0.128), (-0.152, 0.500, -0.116)], 0.014, 0.007, 5,
                  lambda v, u: uv_region('rib', u, v), TORSO, outward=(0, 0.2, -1),
                  cap_start=True, cap_end=True)
        ellipsoid(mesh, (0.162, 0.746, -0.106), (0.015, 0.015, 0.012),
                  lambda v, u: uv_region('metal', u, v), TORSO, 5, 7)
    if CFG['necklace']:
        for k in range(11):
            a = -0.42 * np.pi + 0.84 * np.pi * (k / 10)
            x = 0.080 * np.sin(a)
            z = 0.086 * np.cos(a)
            y = 0.435 - 0.085 * np.cos(a) + 0.010 * (k % 2)
            col = 'metal' if k % 3 == 1 else 'rib'
            ellipsoid(mesh, (x, y, z), (0.0075, 0.0080, 0.0065),
                      lambda v, u, c=col: uv_region(c, u, v), TORSO, 4, 6)
    if CFG['stethoscope']:
        pts = [(-0.074, 0.486, -0.040), (-0.078, 0.480, 0.030), (-0.062, 0.440, 0.084),
               (-0.030, 0.360, 0.113), (0.020, 0.280, 0.119)]
        tube_path(mesh, pts, 0.0075, 0.0075, 5, lambda v, u: uv_region('dark', u, v), TORSO,
                  outward=(0, 0.2, 1), cap_start=True, cap_end=True)
        pts2 = [(0.074, 0.486, -0.040), (0.078, 0.480, 0.030), (0.062, 0.440, 0.084),
                (0.034, 0.370, 0.112), (0.020, 0.310, 0.118)]
        tube_path(mesh, pts2, 0.0075, 0.0075, 5, lambda v, u: uv_region('dark', u, v), TORSO,
                  outward=(0, 0.2, 1), cap_start=True, cap_end=True)
        ellipsoid(mesh, (0.020, 0.268, 0.121), (0.026, 0.030, 0.012),
                  lambda v, u: uv_region('metal', u, v), TORSO, 6, 10)
        ellipsoid(mesh, (0.020, 0.268, 0.130), (0.016, 0.019, 0.008),
                  lambda v, u: uv_region('tank', u, v), TORSO, 5, 8)
    if CFG['camera']:
        # pendant camera on a neck strap
        ellipsoid(mesh, (0.0, 0.285, 0.132), (0.050, 0.036, 0.026),
                  lambda v, u: uv_region('dark', u, v), TORSO, 7, 12)
        ellipsoid(mesh, (0.0, 0.279, 0.158), (0.022, 0.022, 0.014),
                  lambda v, u: uv_region('metal', u, v), TORSO, 6, 10)
        ellipsoid(mesh, (0.0, 0.279, 0.168), (0.013, 0.013, 0.008),
                  lambda v, u: uv_region('eyes', u, v), TORSO, 5, 9)
        ellipsoid(mesh, (0.034, 0.305, 0.140), (0.012, 0.008, 0.010),
                  lambda v, u: uv_region('metal', u, v), TORSO, 4, 6)
        for s in (-1, 1):
            pts = [(s * 0.038, 0.300, 0.126), (s * 0.062, 0.400, 0.104),
                   (s * 0.070, 0.490, 0.020), (s * 0.040, 0.496, -0.046)]
            tube_path(mesh, pts, 0.0075, 0.0045, 4, lambda v, u: uv_region('rib', u, v), TORSO,
                      outward=lambda j, n, p: (p[0], 0.3, abs(p[2])), cap_start=True, cap_end=True)
    if CFG['choker']:
        _ring_tube(mesh, 0.510, 0.051, 0.054, 'dark', 0.009, thick=0.007, seg=16)
        ellipsoid(mesh, (0.0, 0.500, 0.058), (0.010, 0.012, 0.006),
                  lambda v, u: uv_region('metal', u, v), TORSO, 5, 8)
    if CFG['chain']:
        for k in range(7):
            a = 0.05 * np.pi + 0.90 * np.pi * (k / 6)
            ellipsoid(mesh, (0.085 * np.cos(a), 0.438 - 0.085 * np.sin(a), 0.090 * np.sin(a) + 0.010),
                      (0.007, 0.007, 0.007), lambda v, u: uv_region('metal', u, v), TORSO, 4, 5)
    if CFG['patches']:
        for x, y, reg in ((-0.090, 0.350, 'tank'), (0.045, 0.410, 'rib'), (0.082, 0.310, 'rib')):
            z = _front_z(specs, y, x) + 0.010
            ellipsoid(mesh, (x, y, z), (0.026, 0.028, 0.005),
                      lambda v, u, r=reg: uv_region(r, u, v), TORSO, 4, 7)
    fid = CFG['id']
    if fid == 'captain-catastrophe':
        # gold epaulettes with hanging fringe
        for s in (-1, 1):
            ellipsoid(mesh, (s * 0.198, 0.482, 0.000), (0.062, 0.016, 0.066),
                      lambda v, u: uv_region('metal', u, v), TORSO, 5, 8)
            ellipsoid(mesh, (s * 0.198, 0.488, 0.000), (0.030, 0.010, 0.034),
                      lambda v, u: uv_region('rib', u, v), TORSO, 4, 6)
            for k in range(2):
                zz = -0.032 + 0.050 * k
                tube_path(mesh, [(s * 0.252, 0.478, zz), (s * 0.264, 0.446, zz + 0.002)],
                          [0.0075, 0.0055], [0.0075, 0.0055], 4,
                          lambda v, u: uv_region('metal', u, v), TORSO,
                          outward=(s, -0.3, 0), cap_start=True, cap_end=True)
        # crimson sash from the right shoulder to the left hip
        sash = [(-0.132, 0.470, 0.024), (-0.082, 0.420, 0.102), (0.006, 0.330, 0.126),
                (0.092, 0.232, 0.118), (0.140, 0.140, 0.092)]
        tube_path(mesh, sash, 0.021, 0.006, 5,
                  lambda v, u: uv_region('sash', 0.05 + u * 0.9, 0.05 + v * 0.9), TORSO,
                  outward=(0, 0, 1), cap_start=True, cap_end=True)
        # cream waistcoat buttons down the centre
        inner = torso_specs(grow=0.010, depth=0.008, y_lo=-0.060)
        _buttons(mesh, inner, (0.340, 0.240), xs=(0.0,), region='metal', r=0.0065, offset=0.008)
    if fid == 'crash-nurse':
        # clipped hospital ID badge on the left chest
        inner = torso_specs(grow=0.018, depth=0.013, y_lo=-0.060)
        bx, by = -0.072, 0.385
        bz = _front_z(inner, by, bx) + 0.007
        ellipsoid(mesh, (bx, by, bz), (0.026, 0.033, 0.004),
                  lambda v, u: uv_region('tank', u, 0.1 + v * 0.4), TORSO, 5, 9)
        ellipsoid(mesh, (bx, by + 0.022, bz + 0.004), (0.024, 0.0075, 0.003),
                  lambda v, u: uv_region('rib', u, 0.1 + v * 0.2), TORSO, 4, 8)
        ellipsoid(mesh, (bx - 0.009, by - 0.004, bz + 0.005), (0.009, 0.011, 0.0025),
                  lambda v, u: uv_region('dark', u, v), TORSO, 4, 7)
        for k in range(2):
            ellipsoid(mesh, (bx + 0.010, by - 0.002 - 0.008 * k, bz + 0.005), (0.008, 0.0022, 0.002),
                      lambda v, u: uv_region('metal', u, v), TORSO, 4, 6)
        ellipsoid(mesh, (bx, by + 0.038, bz + 0.002), (0.010, 0.007, 0.004),
                  lambda v, u: uv_region('metal', u, v), TORSO, 4, 7)
    if fid == 'castaway':
        # cloth arm sling crossing the chest from the right shoulder
        sling = [(-0.118, 0.470, 0.020), (-0.070, 0.412, 0.098), (0.006, 0.340, 0.122),
                 (0.082, 0.268, 0.118), (0.126, 0.204, 0.100)]
        tube_path(mesh, sling, 0.017, 0.006, 5,
                  lambda v, u: uv_region('tank', 0.1 + u * 0.8, 0.15 + v * 0.6), TORSO,
                  outward=(0, 0, 1), cap_start=True, cap_end=True)
        # sling knot at the shoulder
        ellipsoid(mesh, (-0.118, 0.470, 0.024), (0.022, 0.020, 0.014),
                  lambda v, u: uv_region('tank', u, 0.2 + v * 0.3), TORSO, 5, 8)
