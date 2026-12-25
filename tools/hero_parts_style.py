"""Hair styles, beards, hats and signature head gear for the skinned flyers."""
import numpy as np
from hero_mesh import (HEAD, TORSO, uv_region, loft_y, tube_path, ellipsoid, blend)
from hero_cfg import CFG


def _locks(mesh, skull_pt, locks):
    for lk in locks:
        n = lk.get('n', 6)
        pts, ws, ts = [], [], []
        for j in range(n):
            t = j / (n - 1)
            lon = (1 - t) ** 2 * lk['lon0'] + 2 * (1 - t) * t * lk['lon1'] + t * t * lk['lon2']
            lat = (1 - t) ** 2 * lk['lat0'] + 2 * (1 - t) * t * lk['lat1'] + t * t * lk['lat2']
            lift = lk['lift'] + lk.get('lift_bump', 0.0045) * np.sin(np.pi * t) ** 0.75
            p = skull_pt(lon, lat, lift=lift, scale=lk.get('scale', 1.0))
            pts.append(p)
            wprof = (0.72 + 0.38 * np.sin(np.pi * t ** 0.8)) * (1 - 0.60 * t ** 2.4)
            tprof = (0.75 + 0.35 * np.sin(np.pi * t)) * (1 - 0.55 * t ** 2.2)
            ws.append(max(0.0022, lk['width'] * wprof))
            ts.append(max(0.0016, lk.get('thick', 0.0060) * tprof + 0.0010))
        tube_path(mesh, pts, ws, ts, lk.get('seg', 4),
                  lambda v, u: uv_region(lk.get('region', 'hair2'), 0.06 + u * 0.88, 0.06 + v * 0.88),
                  HEAD, outward=lambda j, n_, p: p - np.array([0.0, 0.622, -0.002]),
                  cap_start=True, cap_end=True)


def hair_locks(mesh, skull_pt, style):
    """Layered swept sections tailored per hair style. All styles share the
    same shingle vocabulary as Noah's hair so the roster reads as one family."""
    locks = []
    if style in ('sweep', 'sidepart', 'combed', 'quiff', 'wavy', 'long', 'shag', 'bun', 'ponytail', 'hero'):
        part = {'sidepart': 0.40, 'combed': 0.26, 'quiff': 0.30}.get(style, 0.44)
        sweep = -0.58 if style not in ('combed',) else -0.72
        n_front = 5 if style == 'sweep' else (3 if style in ('hero', 'wavy') else 4)
        for k in range(n_front):
            t = k / max(1, n_front - 1)
            lat0 = 0.80 + 0.48 * t
            locks.append(dict(
                lon0=part + 0.03 * k, lat0=lat0,
                lon1=0.0, lat1=lat0 - 0.02 + 0.02 * t,
                lon2=sweep + 0.06 * t, lat2=max(0.62, 0.70 + 0.42 * t - 0.10 * t),
                width=0.019 + 0.003 * (k % 2), lift=0.0080 + 0.0004 * (k % 2),
                lift_bump=0.0050 if style != 'quiff' else 0.0110,
                thick=0.0062 if style != 'quiff' else 0.0090))
        # crown cross sweeps
        locks.append(dict(lon0=0.98, lat0=1.10, lon1=0.42, lat1=1.32, lon2=-0.20, lat2=1.24,
                          width=0.018, lift=0.0092, lift_bump=0.0060))
        locks.append(dict(lon0=0.66, lat0=1.36, lon1=0.48, lat1=1.42, lon2=0.08, lat2=1.38,
                          width=0.015, lift=0.0105, lift_bump=0.0035))
        # side sweeps: shorter over the ear, longer when the hair is long
        side_end = {'long': 0.72, 'shag': 0.60, 'wavy': 0.52}.get(style, 0.46)
        side_list = [
            (0.98, 0.76, 1.58, 0.67, 2.28, side_end, 0.0145),
            (1.04, 0.58, 1.64, 0.45, 2.36, side_end - 0.22, 0.0120),
            (0.84, 0.62, 1.10, 0.39, 1.38, max(0.06, side_end - 0.30), 0.0080),
        ]
        if style in ('wavy', 'long', 'shag'):
            side_list = side_list[:2]
        for s in (-1, 1):
            for (lon0, lat0, lon1, lat1, lon2, lat2, w) in side_list:
                locks.append(dict(lon0=s * lon0, lat0=lat0, lon1=s * lon1, lat1=lat1,
                                  lon2=s * lon2, lat2=lat2, width=w, lift=0.0080, lift_bump=0.0035))
        for k in range(2):
            t = k / 1.0
            locks.append(dict(
                lon0=np.pi - 0.52 + 0.52 * t, lat0=0.95 - 0.10 * t,
                lon1=np.pi - 0.34 + 0.34 * t, lat1=0.52 - 0.08 * t,
                lon2=np.pi - 0.42 + 0.42 * t, lat2=0.06 - 0.06 * t,
                width=0.018 - 0.002 * t, lift=0.0080, lift_bump=0.0040))
    elif style == 'curly':
        # a cap of swept base sections plus many tight ringlets
        for k in range(4):
            t = k / 3.0
            locks.append(dict(lon0=0.40, lat0=0.80 + 0.42 * t, lon1=-0.02, lat1=0.80 + 0.44 * t,
                              lon2=-0.56, lat2=0.70 + 0.36 * t, width=0.020, lift=0.0085,
                              lift_bump=0.0060, thick=0.0070))
        for s in (-1, 1):
            locks.append(dict(lon0=s * 1.0, lat0=0.70, lon1=s * 1.56, lat1=0.58,
                              lon2=s * 2.26, lat2=0.42, width=0.016, lift=0.0085, lift_bump=0.0045))
        for k in range(3):
            t = k / 2.0
            locks.append(dict(lon0=np.pi - 0.52 + 0.52 * t, lat0=0.88, lon1=np.pi - 0.34 + 0.34 * t,
                              lat1=0.48, lon2=np.pi - 0.42 + 0.42 * t, lat2=0.04,
                              width=0.016, lift=0.0085, lift_bump=0.0045))
    elif style == 'mohawk':
        # tall central crest: nine swept spikes from forehead to nape
        for k in range(8):
            t = k / 7.0
            lat = 1.32 - 1.12 * t
            base = skull_pt(0.0, lat, lift=0.006)
            h = 0.066 + 0.032 * np.sin(np.pi * t)
            top = skull_pt(0.11 * np.sin(t * 3.0), lat + 0.15, lift=h)
            mid = (base + top) * 0.5 + np.array([0.0, 0.0, -0.012])
            w = 0.016 + 0.006 * np.sin(np.pi * t)
            tube_path(mesh, [base - np.array([0, 0.012, 0]), mid, top],
                      [w, w * 0.80, 0.003], [0.0075, 0.0065, 0.003], 5,
                      lambda v, u: uv_region('hair2', 0.08 + u * 0.84, 0.08 + v * 0.84),
                      HEAD, outward=lambda j, n_, p: p - np.array([0.0, 0.622, -0.002]),
                      cap_start=True, cap_end=True)
        # coloured side stripes shaved into the scalp
        for s in (-1, 1):
            for k, lat in enumerate((0.84,)):
                pts = [skull_pt(s * 1.20, lat, lift=0.0045),
                       skull_pt(s * 1.64, lat - 0.02, lift=0.0045),
                       skull_pt(s * 2.14, lat - 0.06, lift=0.0045)]
                tube_path(mesh, pts, [0.009, 0.010, 0.008], [0.003, 0.003, 0.002], 4,
                          lambda v, u: uv_region('hair2', 0.1 + u * 0.8, 0.1 + v * 0.8), HEAD,
                          outward=lambda j, n_, p: p - np.array([0.0, 0.622, -0.002]),
                          cap_start=True, cap_end=True)
    elif style == 'hero':
        # short blond fringe under the long cap
        for k in range(3):
            t = k / 2.0
            locks.append(dict(lon0=0.32, lat0=0.80 + 0.12 * t, lon1=-0.02, lat1=0.82 + 0.10 * t,
                              lon2=-0.42, lat2=0.70 + 0.12 * t, width=0.020, lift=0.0085,
                              lift_bump=0.0050))
    return locks


def long_hair(mesh, skull_pt, style):
    """Long back and shoulder locks for wavy, long, shag, bun and ponytail."""
    if style in ('long', 'wavy', 'shag'):
        n = {'long': 5, 'wavy': 3, 'shag': 4}[style]
        bottom = {'long': -0.64, 'wavy': -0.50, 'shag': -0.34}[style]
        for k in range(n):
            t = k / (n - 1)
            lon = np.pi + (t - 0.5) * 1.45
            x = 0.090 * np.sin(lon)
            z = -0.004 + 0.098 * np.cos(lon)
            ytop = 0.690 - 0.03 * abs(t - 0.5) * 2
            yend = bottom + 0.06 * np.cos((t - 0.5) * np.pi * 1.3)
            pts = []
            npt = 4
            for j in range(npt):
                u = j / (npt - 1.0)
                y = ytop + (yend - ytop) * u
                # hair falls almost straight, flaring slightly at the tips
                flare = 1.0 + 0.22 * u
                pts.append((x * flare, y, z * flare - 0.010 * np.sin(u * np.pi)))
            w = 0.030 - 0.005 * abs(t - 0.5) * 2
            ws = [w * (0.9 + 0.15 * np.sin(np.pi * j / (npt - 1))) for j in range(npt)]
            ts = [0.016 * (1 - 0.35 * (j / (npt - 1.0)) ** 2) for j in range(npt)]
            tube_path(mesh, pts, ws, ts, 4,
                      lambda v, u: uv_region('hair2', 0.08 + u * 0.84, 0.08 + v * 0.84),
                      HEAD, outward=lambda j, n_, p: (p[0], 0.1, p[2] - 0.02),
                      cap_start=True, cap_end=True)
        # side face-framing strands
        for s in (-1, 1):
            pts = [(s * 0.088, 0.695, 0.032), (s * 0.100, 0.630, 0.040),
                   (s * 0.102, 0.560, 0.026), (s * 0.094, 0.465, 0.000)]
            tube_path(mesh, pts, [0.017, 0.019, 0.017, 0.010],
                      [0.011, 0.012, 0.011, 0.008], 4,
                      lambda v, u: uv_region('hair2', 0.1 + u * 0.8, 0.1 + v * 0.8),
                      HEAD, outward=lambda j, n_, p: (s, 0.1, p[2] + 0.02),
                      cap_start=True, cap_end=True)
    elif style == 'bun':
        # coiled bun high at the back of the crown
        ellipsoid(mesh, (0.0, 0.748, -0.082), (0.056, 0.052, 0.050),
                  lambda v, u: uv_region('hair2', 0.05 + u * 0.9, 0.05 + v * 0.9), HEAD, 9, 14)
        # wrap band at the base of the bun
        pts = []
        for k in range(10):
            a = (k / 10) * np.pi * 2
            pts.append((0.044 * np.cos(a), 0.716 + 0.010 * np.sin(a * 2), -0.062 + 0.024 * np.sin(a)))
        tube_path(mesh, pts, 0.009, 0.007, 5,
                  lambda v, u: uv_region('rib', u, v), HEAD, outward=(0, -0.2, -1),
                  closed=True, cap_start=True, cap_end=True)
        # a few swept strands on the crown leading into the bun
        for s in (-1, 1):
            pts = [(s * 0.055, 0.742, 0.025), (s * 0.045, 0.763, -0.025),
                   (s * 0.022, 0.754, -0.070)]
            tube_path(mesh, pts, [0.015, 0.016, 0.012], [0.007, 0.007, 0.006], 5,
                      lambda v, u: uv_region('hair2', 0.08 + u * 0.84, 0.08 + v * 0.84),
                      HEAD, outward=(s * 0.4, 1, -0.2), cap_start=True, cap_end=True)
    elif style == 'ponytail':
        # high ponytail tied with a band, falling down the back of the head
        pts = []
        rad = []
        for j in range(7):
            t = j / 6.0
            pts.append((0.0, 0.742 - 0.155 * t - 0.025 * np.sin(t * np.pi),
                        -0.072 - 0.085 * np.sin(t * np.pi * 0.72) - 0.012 * t))
            rad.append(0.030 * (0.72 + 0.55 * np.sin(np.pi * min(1.0, t * 1.25))) * (1 - 0.55 * t ** 2))
        tube_path(mesh, pts, [max(0.005, r) for r in rad], [max(0.006, r * 1.16) for r in rad], 7,
                  lambda v, u: uv_region('hair2', 0.08 + u * 0.84, 0.08 + v * 0.84),
                  HEAD, outward=lambda j, n_, p: (p[0], 0.25, p[2] - 0.05),
                  cap_start=True, cap_end=True)
        # hair tie
        ring = []
        for k in range(9):
            a = (k / 9) * np.pi * 2
            ring.append((0.036 * np.cos(a), 0.716 + 0.012 * np.sin(a), -0.070 + 0.024 * np.sin(a) * 0.4))
        tube_path(mesh, ring, 0.008, 0.008, 5,
                  lambda v, u: uv_region('rib', u, v), HEAD, outward=(0, 0.2, -1),
                  closed=True, cap_start=True, cap_end=True)


def curly_curls(mesh, skull_pt):
    """Small overlapping ringlets around the crown, sides and back."""
    pts = [
        (0.0, 0.778, 0.010), (0.058, 0.768, 0.020), (-0.058, 0.768, 0.020),
        (0.090, 0.742, 0.004), (-0.090, 0.742, 0.004), (0.0, 0.784, -0.044),
        (0.062, 0.760, -0.052), (-0.062, 0.760, -0.052),
        (0.102, 0.704, -0.016), (-0.102, 0.704, -0.016),
        (0.060, 0.714, -0.084),
    ]
    for i, p in enumerate(pts):
        r = 0.030 + 0.006 * (i % 3)
        ellipsoid(mesh, p, (r, r * 0.94, r),
                  lambda v, u: uv_region('hair2', 0.06 + u * 0.86, 0.06 + v * 0.86),
                  HEAD, 4, 6)
