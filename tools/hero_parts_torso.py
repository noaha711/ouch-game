"""Hoodie, tank, hood, drawstrings and pockets for the skinned hero."""
import numpy as np
from hero_mesh import TORSO, HEAD, uv_region, blend, loft_y, tube_path, ellipsoid, smoothstep
from hero_cfg import CFG


def add_tank(mesh):
    specs = [
        (-0.055, 0.145, 0.092, 0.096, 0.0),
        (0.030, 0.150, 0.094, 0.098, 0.0),
        (0.100, 0.148, 0.096, 0.098, 0.0),
        (0.180, 0.155, 0.104, 0.103, 0.0),
        (0.260, 0.166, 0.112, 0.108, 0.0),
        (0.330, 0.177, 0.115, 0.110, 0.0),
        (0.390, 0.188, 0.108, 0.106, 0.0),
        (0.430, 0.195, 0.096, 0.098, 0.0),
        (0.455, 0.168, 0.082, 0.084, 0.0),
        (0.472, 0.118, 0.068, 0.070, 0.0),
    ]
    rings = []
    for j, (y, rx, f, b, cz) in enumerate(specs):
        rings.append({'y': y, 'rx': rx, 'rz': (f + b) * 0.5, 'cz': cz + (f - b) * 0.5,
                      'w': TORSO, 'uv_row': (y + 0.055) / 0.557})
    loft_y(mesh, rings, 18,
           lambda u, row, r, i: uv_region('tank', u, row),
           TORSO, cap_bottom=True, cap_top=True, superellipse=0.92)


def loft_open_hoodie(mesh):
    specs = [
        (-0.068, 0.158, 0.106, 0.110, 0.30),
        (0.000, 0.162, 0.107, 0.110, 0.28),
        (0.100, 0.160, 0.108, 0.110, 0.25),
        (0.200, 0.168, 0.118, 0.116, 0.22),
        (0.280, 0.180, 0.126, 0.121, 0.19),
        (0.350, 0.191, 0.129, 0.123, 0.165),
        (0.410, 0.201, 0.121, 0.118, 0.14),
        (0.440, 0.198, 0.108, 0.109, 0.125),
        (0.458, 0.186, 0.097, 0.097, 0.115),
        (0.472, 0.155, 0.084, 0.086, 0.11),
        (0.483, 0.105, 0.070, 0.070, 0.10),
        (0.492, 0.078, 0.062, 0.062, 0.10),
    ]
    seg = 22
    rows = []
    for j, (y, rx, f, b, gap) in enumerate(specs):
        row = []
        for i in range(seg + 1):
            a = gap + (np.pi * 2.0 - 2.0 * gap) * (i / seg)
            sa, ca = np.sin(a), np.cos(a)
            sa = np.sign(sa) * abs(sa) ** 0.92
            ca = np.sign(ca) * abs(ca) ** 0.92
            depth = f if ca >= 0 else b
            x = rx * sa
            z = depth * ca
            # soft cloth wobble, kept subtle so the silhouette stays tailored
            wob = 0.0022 * np.sin(y * 46 + a * 3.0) * np.sin(a * 2.0)
            x += wob * sa
            z += wob * ca
            uv = uv_region('hoodie', i / seg, (y + 0.068) / 0.558)
            row.append(mesh.add_vert((x, y, z), uv, TORSO))
        rows.append(row)
    for j in range(len(rows) - 1):
        lo, hi = rows[j], rows[j + 1]
        for i in range(seg):
            mesh.add_quad(lo[i], lo[i + 1], hi[i + 1], hi[i])
    return specs, rows


def add_hoodie(mesh):
    specs, rows = loft_open_hoodie(mesh)

    # ribbed bottom band follows the open hem arc
    y, rx, f, b, gap = specs[0]
    pts = []
    for i in range(29):
        a = gap + (np.pi * 2.0 - 2.0 * gap) * (i / 28)
        sa, ca = np.sin(a), np.cos(a)
        depth = f if ca >= 0 else b
        pts.append((rx * 1.01 * sa, y - 0.006, depth * 1.01 * ca))
    tube_path(mesh, pts, 0.012, 0.009, 5,
              lambda v, u: uv_region('rib', u, v), TORSO,
              outward=lambda j, n, p: (p[0], 0.1, p[2]), cap_start=True, cap_end=True)

    # zipper tapes / opening edges down both sides of the front
    for side in (0, 1):
        pts = []
        for j, (y, rx, f, b, gap) in enumerate(specs):
            a = gap if side == 0 else np.pi * 2.0 - gap
            sa, ca = np.sin(a), np.cos(a)
            depth = f if ca >= 0 else b
            pts.append(((rx + 0.003) * sa, y, (depth + 0.003) * ca))
        pts = list(reversed(pts))
        tube_path(mesh, pts, [0.0065] * len(pts), [0.0045] * len(pts), 4,
                  lambda v, u: uv_region('rib', u, v), TORSO,
                  outward=lambda j, n, p: (p[0], 0.0, p[2]), cap_start=True, cap_end=True)
        # metal zip teeth line just inside each tape
        zip_pts = []
        for (px, py, pz) in pts:
            zip_pts.append((px * 0.92, py, pz + 0.003))
        tube_path(mesh, zip_pts, [0.0020] * len(zip_pts), [0.0020] * len(zip_pts), 4,
                  lambda v, u: uv_region('metal', u, v), TORSO,
                  outward=(0, 0, 1), cap_start=True, cap_end=True)

    # kangaroo pocket welts on the front panels
    for s in (-1, 1):
        pts = [
            (s * 0.074, 0.020, 0.104),
            (s * 0.094, 0.048, 0.106),
            (s * 0.116, 0.078, 0.103),
            (s * 0.132, 0.104, 0.098),
        ]
        tube_path(mesh, pts, [0.0052] * 4, [0.0042] * 4, 6,
                  lambda v, u: uv_region('rib', u, v), TORSO,
                  outward=lambda j, n, p: (p[0], 0.0, p[2]), cap_start=True, cap_end=True)

    # hood: a thick rolled collar around the back of the neck
    inner = []
    for k in range(11):
        th = 0.60 * np.pi + (0.80 * np.pi) * (k / 10)
        x = 0.100 * np.sin(th)
        z = -0.018 + 0.077 * np.cos(th)
        yy = 0.494 - 0.012 * np.sin(th)
        inner.append((x, yy, z))
    widths = [0.013 + 0.008 * np.sin(np.pi * k / 10) for k in range(11)]
    tube_path(mesh, inner, widths, [0.018] * 11, 6,
              lambda v, u: uv_region('hoodie', u, 0.25 + v * 0.55), TORSO,
              outward=lambda j, n, p: (p[0], 0.25, p[2] + 0.02), cap_start=True, cap_end=True)

    # hood drape hanging down the back between the shoulder blades
    drape = [
        {'y': 0.360, 'rx': 0.045, 'rz': 0.012, 'cz': -0.121, 'w': TORSO},
        {'y': 0.390, 'rx': 0.068, 'rz': 0.018, 'cz': -0.128, 'w': TORSO},
        {'y': 0.425, 'rx': 0.086, 'rz': 0.022, 'cz': -0.127, 'w': TORSO},
        {'y': 0.460, 'rx': 0.090, 'rz': 0.026, 'cz': -0.115, 'w': TORSO},
        {'y': 0.498, 'rx': 0.078, 'rz': 0.027, 'cz': -0.092, 'w': TORSO},
        {'y': 0.520, 'rx': 0.052, 'rz': 0.022, 'cz': -0.072, 'w': TORSO},
    ]
    for j, r in enumerate(drape):
        r['uv_row'] = j / (len(drape) - 1)
    # rings must be bottom -> top, already ascending
    loft_y(mesh, drape, 12,
           lambda u, row, r, i: uv_region('hoodie', u, row),
           TORSO, cap_bottom=True, cap_top=True, superellipse=0.9)
    # dark inner hood opening just behind the neck
    ellipsoid_like = [
        {'y': 0.472, 'rx': 0.072, 'rz': 0.030, 'cz': -0.050, 'w': TORSO, 'uv_row': 0.0},
        {'y': 0.492, 'rx': 0.078, 'rz': 0.033, 'cz': -0.052, 'w': TORSO, 'uv_row': 0.5},
        {'y': 0.512, 'rx': 0.068, 'rz': 0.028, 'cz': -0.045, 'w': TORSO, 'uv_row': 1.0},
    ]
    loft_y(mesh, ellipsoid_like, 10,
           lambda u, row, r, i: uv_region('dark', u, row),
           TORSO, cap_bottom=True, cap_top=True, superellipse=0.9)

    # off-white drawstrings hanging from the collar, with metal aglets
    for s in (-1, 1):
        pts = [
            (s * 0.036, 0.462, 0.083),
            (s * 0.038, 0.430, 0.096),
            (s * 0.040, 0.388, 0.108),
            (s * 0.043, 0.345, 0.112),
            (s * 0.042, 0.310, 0.111),
        ]
        tube_path(mesh, pts, [0.0032] * 5, [0.0032] * 5, 6,
                  lambda v, u: uv_region('tank', u, v), TORSO,
                  outward=(0, 0, 1), cap_start=True, cap_end=True)
        tip = [
            (s * 0.042, 0.310, 0.111),
            (s * 0.042, 0.292, 0.111),
        ]
        tube_path(mesh, tip, [0.0038] * 2, [0.0038] * 2, 6,
                  lambda v, u: uv_region('metal', u, v), TORSO,
                  outward=(0, 0, 1), cap_start=True, cap_end=True)
        # metal eyelet where the string leaves the hood
        ellipsoid(mesh, (s * 0.036, 0.466, 0.083), (0.0065, 0.0065, 0.0030),
                  lambda v, u: uv_region('metal', u, v), TORSO, 5, 8)


def build_torso(mesh):
    if CFG['id'] == 'noah' and CFG['top_style'] == 'hoodie':
        add_tank(mesh)
        add_hoodie(mesh)
        return
    from hero_parts_outfit import build_torso_outfit
    build_torso_outfit(mesh)
