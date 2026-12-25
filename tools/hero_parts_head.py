"""Head, face, hair and glasses for the Phase 2 skinned hero."""
import numpy as np
from hero_mesh import (HEAD, TORSO, Mesh, uv_region, uv_pixel, blend, loft_y, ellipsoid,
                       tube_path, smoothstep)
from hero_cfg import CFG
from hero_parts_style import hair_locks, long_hair, curly_curls, _locks
from hero_parts_gear import (build_beard_geom, build_headbandage, build_nursecap,
                             build_heropcap, build_piratehat, build_helmet,
                             build_robot_head, build_skeleton_face, build_piercings)

HC = np.array([0.0, 0.620, 0.0])


def face_uv(x, y):
    # clamp to the face panel so wider jaws and cheeks never sample a
    # neighbouring atlas region (that showed up as a patch beside the ear)
    u = min(0.985, max(0.015, (x + 0.095) / 0.19))
    v = min(0.985, max(0.015, (0.745 - y) / 0.245))
    return uv_pixel('face', u, v)


def skin_uv(u, v):
    return uv_region('skin', u, v, (2.0, 2.0))


def deform_skull(sx, sy, sz):
    """Map a unit direction to an intentionally modelled skull point."""
    x = 0.086 * sx
    y = 0.621 + 0.118 * sy
    z = 0.098 * sz
    # taper the jaw into a defined chin while keeping the jaw corner (gonion)
    ty = min(1.0, max(0.0, (0.612 - y) / 0.114))
    x *= 1.0 - 0.58 * ty ** 1.60
    x += np.sign(sx) * 0.0075 * np.exp(-((y - 0.584) / 0.022) ** 2) * min(1.0, abs(sx) / 0.55)
    if sz < 0:
        z *= 1.05 + 0.05 * np.exp(-((y - 0.635) / 0.06) ** 2)
    if sz > 0:
        ax = abs(x)
        # brow ridge, temple hollow, eye sockets
        z += 0.013 * np.exp(-((y - 0.664) / 0.013) ** 2) * np.exp(-((ax - 0.036) / 0.036) ** 2)
        z -= 0.014 * np.exp(-((y - 0.648) / 0.018) ** 2) * np.exp(-((ax - 0.036) / 0.024) ** 2)
        z -= 0.005 * np.exp(-((y - 0.672) / 0.030) ** 2) * np.exp(-((ax - 0.075) / 0.020) ** 2)
        # cheekbone ledge and its width
        cheek = np.exp(-((y - 0.620) / 0.022) ** 2) * np.exp(-((ax - 0.062) / 0.024) ** 2)
        z += 0.010 * cheek
        x += np.sign(sx) * 0.006 * cheek
        # muzzle, chin pad and nasolabial hollow
        z += 0.009 * np.exp(-((y - 0.575) / 0.022) ** 2) * np.exp(-(x / 0.040) ** 2)
        z += 0.014 * np.exp(-((y - 0.526) / 0.018) ** 2) * np.exp(-(x / 0.028) ** 2)
        z -= 0.004 * np.exp(-((y - 0.590) / 0.020) ** 2) * np.exp(-((ax - 0.038) / 0.016) ** 2)
        # slight forehead slope
        if y > 0.690:
            z *= 1.0 - 0.08 * ((y - 0.690) / 0.055)
    # per-flyer face shape: cheek width and height, jaw width, chin length,
    # forehead width. Each flyer gets a readable skull of its own while the
    # modelling language stays the same.
    cheek_k = 1.0 + (CFG['cheek'] - 1.0) * np.exp(-((y - 0.618) / 0.030) ** 2)
    ck_y = 0.618 + CFG['cheek_h']
    cheek_k += (CFG['cheek'] - 1.0) * 0.35 * np.exp(-((y - ck_y) / 0.026) ** 2)
    forehead_k = 1.0 + (CFG['forehead'] - 1.0) * np.exp(-((y - 0.702) / 0.045) ** 2)
    jaw_t = min(1.0, max(0.0, (0.610 - y) / 0.105))
    jaw_k = 1.0 + (CFG['jaw'] - 1.0) * jaw_t ** 0.85
    x *= cheek_k * jaw_k * forehead_k
    chin_k = CFG['chin']
    if y < 0.602 and chin_k != 1.0:
        t = min(1.0, (0.602 - y) / 0.085)
        y -= (chin_k - 1.0) * 0.045 * t
    # under-chin slope back toward the neck
    if y < 0.530:
        t = min(1.0, (0.530 - y) / 0.032)
        z -= 0.035 * t * t * (1.0 if sz > 0 else 0.25)
    return (x, y, z)


def build_skull(mesh):
    seg = CFG.get('head_seg', 36)
    lat_seg = CFG.get('head_lat', 22)
    rings = []
    for j in range(lat_seg + 1):
        lat = -1.47 + (np.pi / 2 + 1.47) * (j / lat_seg)
        # avoid an exactly degenerate pole by keeping a tiny cap ring
        if j == lat_seg:
            lat = np.pi / 2 - 0.012
        if j == 0:
            lat = -np.pi / 2 + 0.012
        cl, sl = np.cos(lat), np.sin(lat)
        ids = []
        for i in range(seg):
            lon = (i / seg) * np.pi * 2.0
            sx, sy, sz = cl * np.sin(lon), sl, cl * np.cos(lon)
            p = deform_skull(sx, sy, sz)
            if sz > 0.16:
                uv = face_uv(p[0], p[1])
            else:
                uv = uv_region('skin', lon / (2 * np.pi), (lat + 1.57) / 3.14)
            ids.append(mesh.add_vert(p, uv, HEAD))
        rings.append(ids)
    for j in range(lat_seg):
        lo, hi = rings[j], rings[j + 1]
        for i in range(seg):
            k = (i + 1) % seg
            mesh.add_quad(lo[i], lo[k], hi[k], hi[i])
    cb = mesh.add_vert(deform_skull(0, -1, 0), uv_region('skin', 0.5, 0.9), HEAD)
    ct = mesh.add_vert(deform_skull(0, 1, 0), uv_region('hair', 0.5, 0.1), HEAD)
    for i in range(seg):
        k = (i + 1) % seg
        mesh.add_face(cb, rings[0][k], rings[0][i])
        mesh.add_face(ct, rings[-1][i], rings[-1][k])


def build_neck(mesh):
    nk = CFG['neck']
    reg = 'metal' if CFG['robot'] else 'skin'

    def uvf(u, row, ring, i):
        return uv_region(reg, u, 0.08 + row * 0.42)

    rings = []
    specs = [
        (0.466, 0.079, 0.064, -0.006, [(TORSO, 0.92), (HEAD, 0.08)]),
        (0.486, 0.057, 0.055, -0.004, [(TORSO, 0.66), (HEAD, 0.34)]),
        (0.510, 0.049, 0.051, -0.002, [(TORSO, 0.26), (HEAD, 0.74)]),
        (0.535, 0.047, 0.051, 0.000, [(TORSO, 0.06), (HEAD, 0.94)]),
        (0.560, 0.049, 0.052, 0.001, [(HEAD, 1.0)]),
        (0.586, 0.055, 0.056, 0.002, [(HEAD, 1.0)]),
    ]
    for j, (y, rx, rz, cz, w) in enumerate(specs):
        # per-flyer neck thickness: wiry flyers get a thin neck, heavy ones thick
        rings.append({'y': y, 'rx': rx * nk, 'rz': rz * nk, 'cz': cz, 'w': w,
                      'uv_row': j / (len(specs) - 1)})
    loft_y(mesh, rings, 18, uvf, HEAD, cap_bottom=True, cap_top=True)
    if CFG['robot']:
        for y, r in ((0.492, 0.061 * nk), (0.548, 0.052 * nk)):
            pts = [(r * np.sin(a), y, r * 0.98 * np.cos(a))
                   for a in [(i / 14) * np.pi * 2 for i in range(14)]]
            tube_path(mesh, pts, 0.006, 0.005, 4,
                      lambda v, u: uv_region('dark', u, v), HEAD,
                      outward=lambda j, n, p: (p[0], 0.1, p[2]), closed=True,
                      cap_start=True, cap_end=True)


def build_ears(mesh):
    es = CFG['ear_size']
    for s in (-1, 1):
        # ear plate, helix rim, concha hollow and lobe
        if CFG['ears_pointed']:
            # long tapered fantasy ear angled up and out
            pts = [(s * 0.088, 0.622, -0.002), (s * 0.104, 0.650, -0.012),
                   (s * 0.124, 0.686, -0.026), (s * 0.140, 0.722, -0.040)]
            tube_path(mesh, pts, [0.017, 0.016, 0.010, 0.003], [0.008, 0.007, 0.005, 0.002], 5,
                      lambda v, u: uv_region('skin', u, 0.25 + v * 0.5), HEAD,
                      outward=lambda j, n, p: (s * 0.3, 0.25, 0.9), cap_start=True, cap_end=True)
            ellipsoid(mesh, (s * 0.098, 0.630, -0.002), (0.0085 * es, 0.016 * es, 0.012 * es),
                      lambda v, u: uv_region('skin', u, 0.3 + v * 0.4), HEAD, 4, 7)
            continue
        ellipsoid(mesh, (s * (0.0890 + 0.0018 * es), 0.628, -0.003), (0.0095 * es, 0.027 * es, 0.018 * es),
                  lambda v, u: uv_region('skin', u, 0.2 + v * 0.6), HEAD, 8, 12)
        pts = []
        rad = []
        for k in range(12):
            a = -0.35 + (k / 11) * np.pi * 1.72
            yy = 0.630 + 0.0255 * es * np.sin(a)
            zz = -0.003 + 0.0165 * es * np.cos(a) * (0.72 + 0.28 * np.cos(a * 0.5))
            rad.append(0.0032)
            pts.append((s * (0.0885 + 0.006 * es + 0.0025 * np.sin(a)), yy, zz))
        tube_path(mesh, pts, rad, rad, 6, lambda v, u: uv_region('skin', u, 0.2 + v * 0.5), HEAD,
                  outward=lambda j, n, p: (s, 0, 0))
        ellipsoid(mesh, (s * (0.0880 + 0.006 * es), 0.627, 0.002), (0.0045 * es, 0.013 * es, 0.009 * es),
                  lambda v, u: uv_region('skin', u, 0.65), HEAD, 6, 10)
        ellipsoid(mesh, (s * (0.0880 + 0.0015 * es), 0.607, 0.002), (0.0068 * es, 0.008 * es, 0.007 * es),
                  lambda v, u: uv_region('skin', u, 0.3 + v * 0.4), HEAD, 6, 10)


def build_eyes(mesh):
    es = CFG['eye_size']
    eg = CFG['eye_gap']
    eh = CFG['eye_h']
    et = CFG['eye_tilt']
    bt_k = CFG['brow_thick']
    for s in (-1, 1):
        ex, ey, ez = s * 0.037 * eg, 0.648, 0.0815

        def eye_uv(v, u):
            # ellipsoid calls uvf(latFrac, lonFrac); front (+z) must be centre
            uu = (u + 0.5) % 1.0
            vv = 1.0 - v
            return uv_pixel('eyes', uu, vv)

        ellipsoid(mesh, (ex, ey, ez), (0.0168 * es, 0.0146 * es * eh, 0.0165 * es), eye_uv, HEAD, 8, 14)

        # upper lid rests on the iris; eye_happy lifts the lower lid. eye_h
        # narrows or widens the opening and eye_tilt lifts the outer corner.
        happy = CFG['eye_happy']
        up_pts, low_pts, lash_pts = [], [], []
        for k in range(9):
            t = -1.0 + 2.0 * k / 8
            dx = t * 0.0180 * es
            tl = et * (dx * s / 0.018) * 0.0016 * es
            zsurf = ez + (0.0140 * (1 - 0.55 * t * t) + 0.0006) * es
            up_pts.append((ex + dx, ey + (0.0108 - 0.0020 * t * t) * es * eh + tl, zsurf))
            low_pts.append((ex + dx * 0.95, ey + (-0.0106 + 0.0020 * t * t + 0.0022 * happy) * es * eh + tl * 0.8,
                            zsurf - 0.0012 * es))
            lash_pts.append((ex + dx * 1.02, ey + (0.0072 - 0.0028 * t * t) * es * eh + tl + 0.0010 * et * s * 0.4,
                             zsurf + 0.0016 * es))
        up_w = [(0.0021 + 0.0006 * np.sin(np.pi * k / 8)) * (0.85 + 0.15 * es) for k in range(9)]
        up_t = [0.0034] * 9
        tube_path(mesh, up_pts, up_w, up_t, 7, lambda v, u: uv_region('skin', u, 0.3 + v * 0.4), HEAD,
                  outward=(0, 0, 1))
        low_w = [0.0015] * 9
        low_t = [0.0026] * 9
        tube_path(mesh, low_pts, low_w, low_t, 6, lambda v, u: uv_region('skin', u, 0.3 + v * 0.4), HEAD,
                  outward=(0, 0, 1))
        if not CFG['robot']:
            lash_r = [0.0009 + 0.0005 * np.sin(np.pi * max(0.0, k / 8)) for k in range(9)]
            tube_path(mesh, lash_pts, lash_r, lash_r, 5, lambda v, u: uv_region('brow', u, v), HEAD,
                      outward=(0, 0, 1))

        # eyebrow: relaxed comic arch; per-flyer thickness, tilt and height
        brow_pts = []
        tilt = CFG['brow_tilt']
        by_off = CFG['brow_y']
        for k in range(8):
            t = k / 7
            bx = s * ((0.012 + 0.052 * t) * (0.94 + 0.06 * eg))
            arch = np.sin(np.pi * t) ** 0.8
            sign_raise = 1.0 if s < 0 else 0.6
            by = ey + 0.0282 + by_off + sign_raise * 0.0036 * arch - 0.0020 * t + tilt * (1 - t)
            bz = 0.1080 - 0.012 * t * t - 0.003 * (1 - t) * (1 - t)
            brow_pts.append((bx, by, bz))
        bw = [max(0.0012, (0.0032 + 0.0010 * np.sin(np.pi * k / 7)) * bt_k) for k in range(8)]
        bt = [max(0.0014, 0.0028 * (0.8 + 0.2 * bt_k))] * 8
        tube_path(mesh, brow_pts, bw, bt, 6, lambda v, u: uv_region('brow', u, v), HEAD,
                  outward=(0, 0, 1))


def build_nose(mesh):
    nw = CFG['nose_w']
    nl = CFG['nose_len']
    if nw <= 0.01:
        return
    ny0 = 0.598
    specs = [
        (0.598, 0.0106, 0.0070, 0.107),
        (0.603, 0.0118, 0.0090, 0.111),
        (0.609, 0.0110, 0.0100, 0.116),
        (0.617, 0.0090, 0.0098, 0.113),
        (0.629, 0.0080, 0.0086, 0.107),
        (0.642, 0.0074, 0.0070, 0.102),
        (0.651, 0.0070, 0.0045, 0.099),
    ]
    rings = []
    for j, (y, rx, rz, cz) in enumerate(specs):
        yy = ny0 + (y - ny0) * nl
        rings.append({'y': yy, 'rx': rx * nw, 'rz': rz * (0.9 + 0.1 * nl),
                      'cz': 0.098 + (cz - 0.098) * (0.78 + 0.22 * nl), 'w': HEAD,
                      'uv_row': j / (len(specs) - 1)})
    loft_y(mesh, rings, 12, lambda u, row, r, i: uv_region('nose', u, 0.15 + row * 0.7),
           HEAD, cap_bottom=True, cap_top=True)
    for s in (-1, 1):
        ellipsoid(mesh, (s * 0.0096 * nw, ny0 + 0.0046 * nl, 0.1085), (0.0056 * nw, 0.0050, 0.0062),
                  lambda v, u: uv_region('nose', u, 0.4 + v * 0.5), HEAD, 6, 8)
        # nostril shadow tucked under the tip, invisible from the front
        ellipsoid(mesh, (s * 0.0043 * nw, ny0 - 0.0008 * nl, 0.1070), (0.0020 * nw, 0.0012, 0.0014),
                  lambda v, u: uv_region('dark', u, v), HEAD, 5, 8)


def build_lips(mesh):
    lw_k = CFG['lip_w']
    lf_k = CFG['lip_full']
    if lw_k <= 0.01:
        return

    def zface(x, y):
        base = 0.098 * np.sqrt(max(0.05, 1 - (x / 0.086) ** 2 - ((y - 0.621) / 0.118) ** 2))
        return base + 0.005 * np.exp(-((y - 0.575) / 0.022) ** 2) * np.exp(-(x / 0.040) ** 2)

    up_pts, lo_pts, seam_pts = [], [], []
    uw, ut, lw, lt, sw = [], [], [], [], []
    smile_k = CFG['smile'] / 0.0032
    smirk_k = CFG['smirk'] / 0.0008
    opening = CFG['mouth_open']
    for k in range(11):
        nx0 = -1.0 + 2.0 * (k / 10)
        x = nx0 * 0.028 * lw_k
        nx = x / (0.028 * lw_k)
        taper = (1 - nx * nx) ** 0.62 + 0.05
        smile = 0.0032 * smile_k * max(0.0, -nx) - 0.0008 * smirk_k * max(0.0, nx) * 0.5
        bow = 0.0014 * np.exp(-(x / 0.007) ** 2) * 2.0
        yu = 0.5752 + bow + smile - 0.0012 * nx * nx + opening * 0.5 + 0.0010 * (lf_k - 1.0)
        yl = 0.5674 - 0.0005 * np.exp(-(x / 0.010) ** 2) + smile * 0.85 - opening * 0.5 - 0.0014 * (lf_k - 1.0)
        zc = zface(x, 0.571)
        z = zc + 0.0022 - 0.0030 * nx * nx + max(0.0, lf_k - 1.0) * 0.0016
        up_pts.append((x, yu, z + 0.0008))
        lo_pts.append((x, yl, z + 0.0002))
        seam_pts.append((x, (yu + yl) * 0.5, z + 0.0022))
        uw.append((0.0018 + 0.0019 * taper) * (0.85 + 0.15 * lf_k))
        ut.append((0.0024 + 0.0012 * taper) * (0.85 + 0.15 * lf_k))
        lw.append((0.0022 + 0.0026 * taper) * (0.85 + 0.15 * lf_k))
        lt.append((0.0028 + 0.0017 * taper) * (0.85 + 0.15 * lf_k))
        sw.append(0.0008 + 0.0008 * taper)
    tube_path(mesh, up_pts, uw, ut, 7, lambda v, u: uv_region('lips', u, 0.25 + v * 0.2), HEAD,
              outward=(0, 0, 1))
    tube_path(mesh, lo_pts, lw, lt, 7, lambda v, u: uv_region('lips', u, 0.55 + v * 0.25), HEAD,
              outward=(0, 0, 1))
    tube_path(mesh, seam_pts, sw, [0.0010] * 11, 5,
              lambda v, u: uv_region('dark', u, v), HEAD, outward=(0, 0, 1))


def skull_pt(lon, lat, lift=0.0, scale=1.0):
    rx, ry, rz = 0.095 * scale + lift, 0.128 * scale + lift, 0.105 * scale + lift
    cl = np.cos(lat)
    return np.array([rx * cl * np.sin(lon), 0.622 + ry * np.sin(lat), -0.002 + rz * cl * np.cos(lon)])


def hairline_y(lon):
    # high clean forehead, short sides above the ears, low nape; per-flyer
    # hairline offset raises or lowers the whole line
    c = np.cos(lon)
    hl = CFG['hairline']
    if c >= 0.42:
        return 0.707 + hl + 0.0025 * np.sin(lon * 3.0) + 0.0010 * np.sin(lon * 11)
    if c >= 0.0:
        t = c / 0.42
        return 0.666 + hl * 0.5 + (0.707 - 0.666) * t ** 0.8
    if c >= -0.40:
        t = -c / 0.40
        return 0.666 + hl * 0.5 + (0.584 - 0.666) * t ** 0.85
    return 0.584 + 0.0035 * np.sin(lon * 4.0)


def build_hair(mesh):
    # Thin dark under-cap: it fills gaps between sections and keeps a clean
    # hairline, while the layered swept sections below form the visible hair.
    style = CFG['hair_style']
    if style == 'bald':
        return
    seg, rings_n = (28, 8) if CFG['id'] == 'noah' else (24, 6)
    rings = []
    for j in range(rings_n + 1):
        ids = []
        for i in range(seg):
            lon = (i / seg) * np.pi * 2.0
            ylow = hairline_y(lon)
            lat_low = np.arcsin(max(-0.98, min(0.98, (ylow - 0.622) / 0.128)))
            lat = lat_low + (np.pi / 2 - 0.025 - lat_low) * (j / rings_n)
            lift = 0.0040 + 0.0020 * max(0.0, np.sin(lat)) ** 2
            if style in ('buzz', 'mohawk'):
                lift *= 0.55
            p = skull_pt(lon, lat, lift=lift, scale=1.0)
            p[2] -= 0.003
            uv = uv_region('hair', lon / (2 * np.pi), 0.08 + j / rings_n * 0.72)
            ids.append(mesh.add_vert(p, uv, HEAD))
        rings.append(ids)
    for j in range(rings_n):
        lo, hi = rings[j], rings[j + 1]
        for i in range(seg):
            k = (i + 1) % seg
            mesh.add_quad(lo[i], lo[k], hi[k], hi[i])
    top_c = skull_pt(0, np.pi / 2 - 0.02, lift=0.0060)
    tc = mesh.add_vert(top_c, uv_region('hair', 0.5, 0.05), HEAD)
    for i in range(seg):
        k = (i + 1) % seg
        mesh.add_face(tc, rings[-1][i], rings[-1][k])

    if style != 'sweep':
        if style in ('wavy', 'long', 'shag', 'bun', 'ponytail'):
            long_hair(mesh, skull_pt, style)
        if style == 'curly':
            curly_curls(mesh, skull_pt)
        _locks(mesh, skull_pt, hair_locks(mesh, skull_pt, style))
        return

    # Layered swept sections. Each is a wide, flattened, tapering shingle that
    # hugs the skull, overlaps its neighbours and lifts at the ends so the
    # silhouette reads as stacked hair layers instead of one smooth cap.
    locks = []
    # front layers: five shingles sweeping from the part across the forehead
    for k, (lon0, lat0, lon1, lat1, lon2, lat2, w) in enumerate([
        (0.40, 0.80, 0.00, 0.78, -0.52, 0.70, 0.019),
        (0.46, 0.93, -0.02, 0.92, -0.64, 0.78, 0.021),
        (0.50, 1.05, 0.00, 1.06, -0.72, 0.88, 0.022),
        (0.54, 1.17, 0.05, 1.19, -0.74, 0.99, 0.021),
        (0.58, 1.28, 0.10, 1.33, -0.62, 1.11, 0.020),
    ]):
        locks.append(dict(lon0=lon0, lat0=lat0, lon1=lon1, lat1=lat1, lon2=lon2, lat2=lat2,
                          width=w, lift=0.0080 + 0.0004 * (k % 2), lift_bump=0.0055))
    # cross sweeps over the part side: break up the part line and crown
    locks.append(dict(lon0=0.98, lat0=1.10, lon1=0.42, lat1=1.32, lon2=-0.20, lat2=1.24,
                      width=0.018, lift=0.0092, lift_bump=0.0060))
    locks.append(dict(lon0=1.12, lat0=0.96, lon1=0.74, lat1=1.18, lon2=0.22, lat2=1.21,
                      width=0.016, lift=0.0086, lift_bump=0.0045))
    locks.append(dict(lon0=0.66, lat0=1.36, lon1=0.48, lat1=1.42, lon2=0.08, lat2=1.38,
                      width=0.015, lift=0.0105, lift_bump=0.0035))
    # side layers: three swept-back shingles per side over the ear and temple
    for s in (-1, 1):
        for (lon0, lat0, lon1, lat1, lon2, lat2, w) in [
            (0.98, 0.76, 1.58, 0.67, 2.28, 0.50, 0.0145),
            (1.04, 0.58, 1.64, 0.45, 2.36, 0.27, 0.0120),
            (0.84, 0.62, 1.10, 0.39, 1.38, 0.18, 0.0080),
        ]:
            locks.append(dict(lon0=s * lon0, lat0=lat0, lon1=s * lon1, lat1=lat1,
                              lon2=s * lon2, lat2=lat2, width=w, lift=0.0080, lift_bump=0.0035))
    # back crown and nape shingles
    for k in range(3):
        t = k / 2.0
        locks.append(dict(
            lon0=np.pi - 0.52 + 0.52 * t, lat0=0.95 - 0.10 * t,
            lon1=np.pi - 0.34 + 0.34 * t, lat1=0.52 - 0.08 * t,
            lon2=np.pi - 0.42 + 0.42 * t, lat2=0.06 - 0.06 * t,
            width=0.018 - 0.002 * t, lift=0.0080, lift_bump=0.0040,
        ))
    for lk in locks:
        n = 6
        pts, ws, ts = [], [], []
        for j in range(n):
            t = j / (n - 1)
            lon = (1 - t) ** 2 * lk['lon0'] + 2 * (1 - t) * t * lk['lon1'] + t * t * lk['lon2']
            lat = (1 - t) ** 2 * lk['lat0'] + 2 * (1 - t) * t * lk['lat1'] + t * t * lk['lat2']
            lift = lk['lift'] + lk['lift_bump'] * np.sin(np.pi * t) ** 0.75
            pts.append(skull_pt(lon, lat, lift=lift))
            wprof = (0.72 + 0.38 * np.sin(np.pi * t ** 0.8)) * (1 - 0.60 * t ** 2.4)
            tprof = (0.75 + 0.35 * np.sin(np.pi * t)) * (1 - 0.55 * t ** 2.2)
            ws.append(max(0.0022, lk['width'] * wprof))
            ts.append(max(0.0016, 0.0060 * tprof + 0.0010))
        tube_path(mesh, pts, ws, ts, 5,
                  lambda v, u: uv_region('hair2', 0.06 + u * 0.88, 0.06 + v * 0.88),
                  HEAD, outward=lambda j, n_, p: p - np.array([0.0, 0.622, -0.002]),
                  cap_start=True, cap_end=True)


def _round_glasses(mesh):
    for s in (-1, 1):
        cx, cy, cz = s * 0.0375, 0.643, 0.113
        r = 0.0295
        pts = []
        for k in range(18):
            a = (k / 18) * np.pi * 2.0
            pts.append((cx + r * np.cos(a), cy + r * np.sin(a), cz))
        tube_path(mesh, pts, 0.0022, 0.0022, 6, lambda v, u: uv_region('metal', u, v), HEAD,
                  outward=lambda j, n, p: (p[0] - cx, p[1] - cy, 0.0), closed=True)
        # lens disc
        seg = 16
        c = mesh.add_vert((cx, cy, cz - 0.0015), uv_region('metal', 0.5, 0.5), HEAD)
        ring = []
        for k in range(seg):
            a = (k / seg) * 2 * np.pi
            ring.append(mesh.add_vert((cx + (r - 0.002) * np.cos(a), cy + (r - 0.002) * np.sin(a), cz - 0.0015),
                                      uv_region('metal', 0.5, 0.5), HEAD))
        for k in range(seg):
            mesh.add_face(c, ring[k], ring[(k + 1) % seg], glass=True)
        # temple arm back to the ear
        arm = [
            (s * 0.067, 0.644, 0.109),
            (s * 0.080, 0.644, 0.075),
            (s * 0.088, 0.643, 0.035),
            (s * 0.092, 0.638, -0.004),
            (s * 0.091, 0.630, -0.014),
        ]
        tube_path(mesh, arm, 0.0022, 0.0022, 5, lambda v, u: uv_region('metal', u, v), HEAD,
                  outward=lambda j, n_, p: (s, 0.2, 0))
    bridge = [(-0.008, 0.650, 0.114), (0.0, 0.655, 0.117), (0.008, 0.650, 0.114)]
    tube_path(mesh, bridge, 0.0025, 0.0025, 6, lambda v, u: uv_region('metal', u, v), HEAD,
              outward=(0, 0, 1))
    # nose pads rest either side of the bridge
    for s in (-1, 1):
        ellipsoid(mesh, (s * 0.0095, 0.635, 0.107), (0.0028, 0.0052, 0.0028),
                  lambda v, u: uv_region('metal', u, v), HEAD, 5, 7)


def build_glasses(mesh):
    style = CFG['glasses']
    if style == 'round':
        _round_glasses(mesh)
    elif style == 'shades':
        # holiday sunglasses: two dark rounded lenses with a bold frame
        for s in (-1, 1):
            cx, cy, cz = s * 0.039, 0.648, 0.110
            ellipsoid(mesh, (cx, cy, cz), (0.029, 0.018, 0.006),
                      lambda v, u: uv_region('dark', u, 0.2 + v * 0.5), HEAD, 7, 12)
            pts = []
            for k in range(1):
                pts.append((cx - 0.029, cy, cz + 0.002))
            tube_path(mesh, [(cx - 0.029, cy - 0.008, cz + 0.004), (cx - 0.028, cy + 0.010, cz + 0.002),
                             (cx, cy + 0.018, cz + 0.003), (cx + 0.028, cy + 0.010, cz + 0.002),
                             (cx + 0.029, cy - 0.008, cz + 0.004)],
                      0.0034, 0.0030, 5, lambda v, u: uv_region('metal', u, v), HEAD,
                      outward=(0, 0, 1), cap_start=True, cap_end=True)
            tube_path(mesh, [(s * 0.068, 0.650, 0.106), (s * 0.082, 0.650, 0.070),
                             (s * 0.090, 0.646, 0.030), (s * 0.092, 0.634, -0.008)],
                      0.0030, 0.0030, 4, lambda v, u: uv_region('metal', u, v), HEAD,
                      outward=(s, 0.2, 0), cap_start=True, cap_end=True)
        tube_path(mesh, [(-0.010, 0.650, 0.113), (0.0, 0.654, 0.115), (0.010, 0.650, 0.113)],
                  0.0034, 0.0030, 5, lambda v, u: uv_region('metal', u, v), HEAD,
                  outward=(0, 0, 1), cap_start=True, cap_end=True)
    elif style == 'eyepatch':
        # black patch over the right eye with a strap round the head
        ellipsoid(mesh, (-0.038, 0.649, 0.108), (0.023, 0.019, 0.006),
                  lambda v, u: uv_region('dark', u, 0.2 + v * 0.4), HEAD, 7, 12)
        pts = [(-0.055, 0.660, 0.094), (-0.084, 0.672, 0.040), (-0.088, 0.658, -0.020),
               (-0.050, 0.678, -0.080), (0.020, 0.700, -0.104), (0.078, 0.694, -0.060),
               (0.090, 0.676, 0.010), (0.080, 0.668, 0.060)]
        tube_path(mesh, pts, 0.0042, 0.0032, 4,
                  lambda v, u: uv_region('dark', u, 0.5 + v * 0.3), HEAD,
                  outward=lambda j, n, p: (p[0] * 0.6, 0.5, p[2] * 0.6),
                  cap_start=True, cap_end=True)


def build_head(mesh):
    if CFG['headgear'] == 'helmet':
        build_neck(mesh)
        build_helmet(mesh)
        return
    if CFG['robot']:
        build_neck(mesh)
        build_robot_head(mesh)
        return
    build_skull(mesh)
    build_neck(mesh)
    if not CFG['skeleton']:
        build_ears(mesh)
        build_eyes(mesh)
        build_nose(mesh)
        build_lips(mesh)
        build_hair(mesh)
        if CFG['piercings']:
            build_piercings(mesh)
    else:
        build_skeleton_face(mesh)
    build_glasses(mesh)
    build_beard_geom(mesh)
    gear = CFG['headgear']
    if gear == 'nurseCap':
        build_nursecap(mesh)
    elif gear == 'heroCap':
        build_heropcap(mesh, 'hoodie')
    elif gear == 'pirateHat':
        build_piratehat(mesh)
    elif gear == 'headBandage':
        build_headbandage(mesh)
