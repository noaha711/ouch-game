"""Hand-painted PS2 / early-Xbox era 1024 px character atlas and normal map.

Everything is painted originally with NumPy and Pillow: face planes, stubble,
brows, lip and eye swatches, fleece, rib knit, denim twill, hair strands, shoe
leather and rubber sole. Colours and pattern families come from hero_cfg.CFG,
so the same painter dresses every flyer in the roster.
"""
import io
import numpy as np
from PIL import Image, ImageDraw
from hero_mesh import W, H, REGIONS
from hero_cfg import CFG


def rgbc(name):
    return np.array(CFG[name], dtype=np.float32)


def pix(region):
    x0, y0, x1, y1 = REGIONS[region]
    return x0, y0, x1 - x0, y1 - y0


def arr(size):
    return np.zeros((size[1], size[0], 3), dtype=np.float32)


def paint_from_float(a):
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGB')


def noise2(w, h, scale, seed):
    rng = np.random.default_rng(seed)
    small = rng.random((max(2, h // scale), max(2, w // scale))).astype(np.float32)
    im = Image.fromarray((small * 255).astype(np.uint8), 'L').resize((w, h), Image.Resampling.BICUBIC)
    return np.asarray(im, dtype=np.float32) / 255.0


def face_coords(w, h):
    xs = (np.arange(w) + 0.5) / w
    ys = (np.arange(h) + 0.5) / h
    X = xs[None, :] * 0.19 - 0.095
    Y = 0.745 - ys[:, None] * 0.245
    return X, Y


def make_face_region(w=512, h=512):
    X, Y = face_coords(w, h)
    skin = rgbc('skin')
    skin_light = rgbc('skin_light')
    skin_shade = rgbc('skin_shade')
    base = np.zeros((h, w, 3), dtype=np.float32)
    base[:] = skin
    g = np.zeros((h, w), dtype=np.float32)

    def blob(cx, cy, rx, ry, power=1.0):
        return np.exp(-(((X - cx) / rx) ** 2 + ((Y - cy) / ry) ** 2) ** power)

    # broad painted planes: forehead light, temples and side planes cool shade
    g += 12 * blob(0, 0.700, 0.060, 0.045)
    g -= 8 * blob(0.080, 0.665, 0.030, 0.060)
    g -= 8 * blob(-0.080, 0.665, 0.030, 0.060)
    g -= 5 * (np.abs(X) / 0.095) ** 2.2
    g += 7 * blob(0.052, 0.622, 0.027, 0.025)
    g += 7 * blob(-0.052, 0.622, 0.027, 0.025)
    g -= 4 * blob(0.048, 0.585, 0.026, 0.024)
    g -= 4 * blob(-0.048, 0.585, 0.026, 0.024)
    g -= 12 * blob(0.037, 0.654, 0.028, 0.020)
    g -= 12 * blob(-0.037, 0.654, 0.028, 0.020)
    g += 6 * blob(0.036, 0.674, 0.035, 0.010)
    g += 6 * blob(-0.036, 0.674, 0.035, 0.010)
    g += 9 * blob(0, 0.635, 0.008, 0.035)
    g -= 7 * blob(0.019, 0.617, 0.012, 0.030)
    g -= 7 * blob(-0.019, 0.617, 0.012, 0.030)
    warm = 0.18 * blob(0.058, 0.620, 0.025, 0.024) + 0.18 * blob(-0.058, 0.620, 0.025, 0.024)
    g += 6 * blob(0, 0.575, 0.032, 0.020)
    g += 8 * blob(0, 0.528, 0.030, 0.017)
    g -= 6 * blob(0, 0.545, 0.040, 0.010)
    g -= 26 * np.clip((0.535 - Y) / 0.040, 0, 1) ** 1.4

    # stubble / beard shadow painted under the geometry
    beard = CFG['beard']
    strength = 0.16 + 0.55 * CFG['beard_heavy']
    if beard == 'stubble':
        strength = max(strength, 0.35 + 0.35 * CFG['beard_heavy'])
    elif beard == 'full':
        strength = 0.72
    elif beard == 'goatee':
        strength = 0.25
    st = blob(0, 0.563, 0.068, 0.032) * 0.34
    st += blob(0.066, 0.596, 0.028, 0.040) * 0.16
    st += blob(-0.066, 0.596, 0.028, 0.040) * 0.16
    st += blob(0, 0.535, 0.048, 0.024) * 0.24
    if beard == 'full':
        st += blob(0, 0.556, 0.078, 0.038) * 0.55
        st += blob(0, 0.600, 0.038, 0.012) * 0.45
    elif beard == 'goatee':
        st = blob(0, 0.550, 0.032, 0.026) * 0.55 + blob(0, 0.598, 0.028, 0.009) * 0.35
    st *= np.clip((0.612 - Y) / 0.05, 0, 1)
    lip = blob(0, 0.566, 0.036, 0.015)
    st *= (1 - 0.85 * lip)
    st = np.clip(st * strength * 1.8, 0, 0.72)

    arr_ = base.copy()
    arr_ += g[:, :, None] * (0.35 + (skin_light - skin_shade) / 160.0)
    blush_k = CFG['blush'] * 1.15
    arr_ = arr_ * (1 - warm[:, :, None] * blush_k) + np.array([206, 126, 108], dtype=np.float32) * (warm[:, :, None] * blush_k)
    if CFG['robot']:
        # brushed metal planes, panel seams and a dark jaw line
        brushed = (noise2(w, h, 2, 11) - 0.5) * 12
        arr_ = base + (g[:, :, None] * 0.7) + brushed[:, :, None]
        seam = np.exp(-((Y - 0.612) / 0.0025) ** 2) + np.exp(-((np.abs(X) - 0.055) / 0.002) ** 2) * np.clip((0.66 - Y) / 0.06, 0, 1)
        arr_ -= np.clip(seam, 0, 1)[:, :, None] * 55
        rivet = np.exp(-(((np.abs(X) - 0.070) / 0.006) ** 2 + ((Y - 0.640) / 0.006) ** 2))
        arr_ += rivet[:, :, None] * 42
    elif CFG['skeleton']:
        # aged bone: warm planes, porous grain, sutures and fine cracks
        arr_ = base.copy()
        arr_ += g[:, :, None] * 0.55
        pore = (noise2(w, h, 2, 41) - 0.5) * 9 + (noise2(w, h, 9, 42) - 0.5) * 6
        arr_ += pore[:, :, None]
        t = np.clip((Y - 0.690) / 0.040, 0, 1)
        suture = np.exp(-((X - 0.013 * np.sin(Y * 420) - 0.0) / 0.0016) ** 2) * t
        suture += np.exp(-((Y - 0.716 - 0.004 * np.sin(X * 180)) / 0.0016) ** 2) * np.clip((0.07 - np.abs(X)) / 0.03, 0, 1)
        arr_ -= np.clip(suture, 0, 1)[:, :, None] * 42
        crack = np.exp(-((X - 0.060 - 0.02 * (Y - 0.66)) / 0.0012) ** 2) * np.clip((0.67 - Y) / 0.02, 0, 1) * np.clip((Y - 0.625) / 0.02, 0, 1)
        arr_ -= np.clip(crack, 0, 1)[:, :, None] * 34
    else:
        stn = noise2(w, h, 3, 11) * 0.5 + noise2(w, h, 7, 12) * 0.5
        stw = np.clip(st * (0.55 + 0.55 * stn), 0, 0.72)[:, :, None]
        stubble_col = rgbc('brow') if CFG['beard_grey'] is None else rgbc('beard_grey')
        arr_ = arr_ * (1 - stw) + stubble_col * stw
        # smoky eye liner / shadow painted around the sockets
        liner = CFG['eye_liner']
        if liner > 0:
            lshade = np.clip((blob(0.037, 0.652, 0.032, 0.021) + blob(-0.037, 0.652, 0.032, 0.021)) * liner * 1.5, 0, 1)
            arr_ = arr_ * (1 - lshade[:, :, None] * 0.62) + np.array([24, 16, 24], dtype=np.float32) * (lshade[:, :, None] * 0.62)
        arr_ += (noise2(w, h, 5, 13) - 0.5)[:, :, None] * 2.2
    img = paint_from_float(arr_)
    if CFG['robot']:
        return img
    d = ImageDraw.Draw(img)

    def p(x, y):
        return (int(round((x + 0.095) / 0.19 * w)), int(round((0.745 - y) / 0.245 * h)))

    def box(xa, ya, xb, yb):
        ax, ay = p(xa, ya)
        bx, by = p(xb, yb)
        return [min(ax, bx), min(ay, by), max(ax, bx), max(ay, by)]

    def col(rgbv, f=1.0):
        return tuple(int(v) for v in np.clip(np.array(rgbv, dtype=np.float32) * f, 0, 255))

    if CFG['skeleton']:
        return img

    # soft philtrum shadow and a few painted character marks
    d.line([p(-0.002, 0.594), p(-0.003, 0.578)], fill=col(skin_shade + 18), width=2)
    d.ellipse(box(0.064, 0.628, 0.069, 0.633), fill=col(skin_shade + 4))
    d.ellipse(box(-0.070, 0.601, -0.067, 0.604), fill=col(skin_shade + 10))
    d.arc(box(-0.010, 0.535, 0.010, 0.550), 250, 290, fill=col(skin_shade - 4), width=2)

    # ---- Phase 3 painted skin variation, all deliberate shapes, not noise
    rng = np.random.default_rng(7)
    fr = CFG['freckles']
    if fr > 0:
        n_fr = int(46 * fr)
        for _ in range(n_fr):
            s = 1 if rng.random() < 0.5 else -1
            x = s * (0.018 + rng.random() * 0.046)
            y = 0.604 + rng.random() * 0.036
            if 0.618 < y < 0.640 and x * s < 0.020:
                continue
            r = 1.0 + rng.random() * 1.6
            px, py = p(x, y)
            fill = col(skin * 0.70 + np.array([34, 12, 6]), 1.0)
            d.ellipse([px - r, py - r, px + r, py + r], fill=fill)
        # a slightly warmer nose tip for the sun-freckled flyers
        d.ellipse(box(-0.008, 0.598, 0.008, 0.610), fill=None, outline=col(skin_shade + 12), width=1)
    # age lines: forehead creases and crow's feet
    age = CFG['age_lines']
    if age > 0:
        for k, yy in enumerate((0.692, 0.699, 0.706)):
            a0, a1 = p(-(0.036 - 0.004 * k), yy), p(0.036 - 0.004 * k, yy + 0.001)
            d.line([a0, ((a0[0] + a1[0]) // 2, a0[1] - 2), a1], fill=col(skin_shade + 26), width=1 if k else 2)
        for s in (-1, 1):
            for dy in (-0.006, 0.002, 0.010):
                d.line([p(s * 0.060, 0.648 + dy * 0.2), p(s * 0.069, 0.642 + dy)], fill=col(skin_shade + 22), width=1)
        # smile fold from the nose wing to the mouth corner
        for s in (-1, 1):
            d.line([p(s * 0.024, 0.596), p(s * 0.031, 0.580), p(s * 0.033, 0.566)], fill=col(skin_shade + 24), width=1)
    # scars: pale healed line with a darker edge
    scar = CFG['scar']
    if scar:
        pts = {'brow': [(0.038, 0.676), (0.049, 0.668), (0.058, 0.656)],
               'cheek': [(0.052, 0.606), (0.062, 0.596), (0.068, 0.584)],
               'chin': [(0.004, 0.556), (0.012, 0.540), (0.006, 0.528)]}.get(scar, [])
        if pts:
            pix = [p(x, y) for x, y in pts]
            d.line(pix, fill=col(skin_shade + 4), width=4)
            d.line(pix, fill=col(skin_light * 1.04 + 8), width=2)
            for x, y in pts[::2]:
                px, py = p(x, y)
                d.line([px - 3, py - 2, px + 3, py + 2], fill=col(skin_shade + 18), width=1)
    # subtle under-eye shadow for tired flyers
    if CFG['id'] in ('nine-to-five', 'dusty-drifter', 'midnight-mercy'):
        for s in (-1, 1):
            d.arc(box(s * 0.037 - 0.022, 0.626, s * 0.037 + 0.022, 0.642), 20, 160,
                  fill=col(skin_shade + 14), width=2)
    return img


def make_eye_region(w=128, h=128):
    # Angular mapping on the eyeball: u wraps 360 deg of longitude around the
    # front (+z) and v spans 180 deg of latitude, so the iris is a frontal disc.
    yy, xx = np.mgrid[0:h, 0:w]
    lon = ((xx + 0.5) / w - 0.5) * 2 * np.pi
    lat = (0.5 - (yy + 0.5) / h) * np.pi
    cz = np.cos(lat) * np.cos(lon)
    cy = np.sin(lat)
    sclera = rgbc('sclera')
    out = np.zeros((h, w, 3), dtype=np.float32)
    out[:] = sclera
    corner = np.clip((0.55 - cz) / 0.8, 0, 1)
    out -= corner[:, :, None] * np.array([32, 45, 48])
    out -= np.clip(cy - 0.25, 0, 1)[:, :, None] * np.array([42, 38, 32])

    iris_c = np.cos(np.radians(34.5))
    pupil_c = np.cos(np.radians(13.0))
    lim_c = np.cos(np.radians(36.5))
    if CFG['robot']:
        # glowing sensor lens: a bright disc, a dark rim and no pupil softness
        iris_c = np.cos(np.radians(40.0))
        lim_c = np.cos(np.radians(43.0))
        pupil_c = np.cos(np.radians(15.0))
        ring = (cz > lim_c) & (cz <= iris_c)
        iris = cz > iris_c
        out[:] = (26, 36, 42)
        out[ring] = (14, 26, 32)
        out[iris] = rgbc('iris')
        depth = np.clip((cz - iris_c) / (1 - iris_c), 0, 1)
        out[iris] += (depth[iris] - 0.3)[:, None] * np.array([40, 30, 10])
        out[cz > pupil_c] = (220, 250, 255)
        return paint_from_float(np.clip(out, 0, 255))

    ring = (cz > lim_c) & (cz <= iris_c)
    iris = cz > iris_c
    iris_col = rgbc('iris')
    out[ring] = np.clip(iris_col * 0.36, 0, 255)
    out[iris] = iris_col
    depth = np.clip((cz - iris_c) / (1 - iris_c), 0, 1)
    out[iris] += (depth[iris] - 0.35)[:, None] * np.array([46, 34, 18])
    lower = np.clip((-cy - 0.02) / 0.22, 0, 1)
    out += (iris * lower)[:, :, None] * np.array([52, 38, 14])
    # pupil is dark, tinted toward the iris so pale eyes keep their colour
    pupil_col = np.clip(iris_col * 0.12, 0, 28)
    out[cz > pupil_c] = pupil_col
    hl = ((lon + 0.16) ** 2 + (lat - 0.2) ** 2) < 0.085 ** 2
    out[hl & iris] = (255, 250, 236)
    return paint_from_float(np.clip(out, 0, 255))


def make_skin_region(w, h, warm=False):
    g = np.zeros((h, w, 3), dtype=np.float32)
    c = rgbc('skin')
    if warm:
        c = c * 0.985 + np.array([2, 1, 1], dtype=np.float32)
    g[:] = c
    yy, xx = np.mgrid[0:h, 0:w]
    n = noise2(w, h, 8, 21) - 0.5
    g += n[:, :, None] * 4
    fx = np.abs((xx / w) - 0.5) * 2
    fy = np.abs((yy / h) - 0.5) * 2
    edge = np.clip((fx ** 2 + fy ** 2) ** 0.5, 0, 1)
    g -= edge[:, :, None] * np.array([11, 13, 12])
    if CFG['robot']:
        seam = np.exp(-((yy / h - 0.5) / 0.02) ** 2)
        g -= seam[:, :, None] * 26
    return paint_from_float(g)


def make_swatch(color, w, h, seed=1, contrast=10, vertical=True):
    a = np.zeros((h, w, 3), dtype=np.float32)
    a[:] = np.array(color, dtype=np.float32)
    n = noise2(w, h, 5, seed) - 0.5
    a += n[:, :, None] * contrast
    img = paint_from_float(a)
    if vertical:
        d = ImageDraw.Draw(img)
        for x in range(0, w, 8):
            d.line([(x, 0), (x, h)], fill=tuple(max(0, min(255, int(v - contrast * 0.6))) for v in color), width=1)
    return img


def make_lips(w=128, h=128):
    a = np.zeros((h, w, 3), dtype=np.float32)
    yy, xx = np.mgrid[0:h, 0:w]
    v = yy / h
    col = rgbc('lips')
    col = col * (0.86 + 0.27 * np.exp(-((v - 0.35) / 0.22) ** 2))[:, :, None]
    a[:] = col
    return paint_from_float(a)


def make_hair(w, h, seed=31, highlight=0.22, tile='hair'):
    yy, xx = np.mgrid[0:h, 0:w]
    u = xx / w
    v = yy / h
    dark = rgbc('hair_dark')
    mid = rgbc('hair_mid')
    light = rgbc('hair_light')
    a = np.zeros((h, w, 3), dtype=np.float32)
    a[:] = dark
    style = CFG['hair_style']
    if style == 'curly':
        # tight hand-painted curls: bright ringlets over dark shadow
        cx = np.sin(u * 2 * np.pi * 14 + np.sin(v * 2 * np.pi * 7) * 1.5)
        cy = np.sin(v * 2 * np.pi * 9 + np.cos(u * 2 * np.pi * 6) * 1.4)
        ridge = np.clip((cx * cy) * 0.5 + 0.5, 0, 1) ** 1.4
        a = dark + ridge[:, :, None] * (light - dark) * (highlight + 0.28)
        a += (mid - dark) * (0.5 * (1 - ridge))[:, :, None]
    else:
        # broad hand-painted locks: wavy vertical strands, dark gaps and warm ridges
        wob = 0.025 * np.sin(v * 2 * np.pi * 2 + 0.8) + 0.012 * np.sin(v * 2 * np.pi * 5)
        freq = 26 if style in ('buzz', 'mohawk') else 22
        s1 = np.sin((u + wob) * 2 * np.pi * freq) * 0.5 + 0.5
        s2 = np.sin((u + wob * 1.7) * 2 * np.pi * 11 + 1.3) * 0.5 + 0.5
        ridge = np.clip(s1 ** 2 * 0.50 + s2 ** 3 * 0.50, 0, 1)
        a += ridge[:, :, None] * (light - a) * highlight
        a += (mid - dark) * 0.35 * (ridge ** 0.6)[:, :, None]
    n = noise2(w, h, 4, seed) - 0.5
    a += n[:, :, None] * 4
    grey = CFG['hair_grey'] if tile == 'hair' else None
    if grey is not None:
        gcol = np.array(grey, dtype=np.float32)
        strand = np.clip(np.sin((u * 1.0 + 0.02 * np.sin(v * 18)) * 2 * np.pi * 34) * 0.5 + 0.5, 0, 1) ** 8
        streak = strand * (0.55 if tile == 'hair' else 0.35)
        a = a * (1 - streak[:, :, None]) + gcol * streak[:, :, None]
    return paint_from_float(a)


def _seams(a, u, v, dark, light, strength=0.5, panels=(0.25, 0.75)):
    """Painted garment construction: side seams with stitch highlights, hem and
    shoulder yoke lines. Deliberate lines instead of noise."""
    for pu in panels:
        seam = np.exp(-((u - pu) / 0.0045) ** 2)
        a -= seam[:, :, None] * dark * (0.35 * strength)
        stitch = np.exp(-((u - pu - 0.010) / 0.0022) ** 2) * (np.sin(v * 2 * np.pi * 42) > 0.1)
        a += stitch[:, :, None] * (light - dark) * (0.16 * strength)
    hem = np.exp(-((v - 0.955) / 0.012) ** 2)
    a -= hem[:, :, None] * dark * (0.45 * strength)
    hem2 = np.exp(-((v - 0.930) / 0.0035) ** 2) * (np.sin(u * 2 * np.pi * 46) > 0.15)
    a += hem2[:, :, None] * (light - dark) * (0.20 * strength)
    yoke = np.exp(-((v - 0.140) / 0.012) ** 2)
    a -= yoke[:, :, None] * dark * (0.22 * strength)


def _wear(a, u, v, light, seed=5):
    """Subtle edge wear and press-folds, kept broad and readable."""
    elbow = np.clip(1 - np.abs(u - 0.50) / 0.28, 0, 1) * np.clip(1 - np.abs(v - 0.62) / 0.16, 0, 1)
    a += elbow[:, :, None] * (light - a) * 0.10
    # two broad diagonal drape folds from the side seam
    fold = np.exp(-((v - 0.36 + 0.22 * np.sin(u * np.pi)) / 0.030) ** 2)
    fold += np.exp(-((v - 0.70 + 0.16 * np.sin(u * np.pi + 0.6)) / 0.026) ** 2) * 0.8
    a -= fold[:, :, None] * np.array([16, 15, 14], dtype=np.float32) * 0.65


def _draw_top_pattern(a, u, v, kind):
    top = rgbc('top')
    alt = rgbc('top_accent')
    light = rgbc('top_light')
    dark = rgbc('top_dark')
    if kind == 'suit':
        # fine worsted wool: diagonal twill, pressed crease, pocket beat, seams
        tw = np.sin((u * 46 + v * 46) * 2 * np.pi) * 0.5 + 0.5
        a += (tw ** 2)[:, :, None] * (light - top) * 0.20
        _seams(a, u, v, dark, light, 0.85)
        press = np.exp(-((u - 0.5) / 0.012) ** 2)
        a += press[:, :, None] * (light - top) * 0.25
        # breast pocket welt and two hip flap lines
        for py, ph, x0, x1 in ((0.36, 0.012, 0.58, 0.80), (0.78, 0.018, 0.52, 0.86), (0.80, 0.018, 0.14, 0.48)):
            inside = np.exp(-((v - py) / ph) ** 2) * (u > x0) * (u < x1)
            a = a * (1 - inside[:, :, None] * 0.42) + dark * (inside[:, :, None] * 0.42)
            edge = np.exp(-((v - py - 0.016) / 0.004) ** 2) * (u > x0) * (u < x1)
            a += edge[:, :, None] * (light - top) * 0.40
    elif kind == 'nurse':
        # crisp white uniform: soft vertical folds, belt crease, side seams
        fold = np.sin(u * 2 * np.pi * 3 + 0.4) * 0.5 + 0.5
        a -= (fold ** 5)[:, :, None] * np.array([26, 24, 22], dtype=np.float32) * 0.8
        hi = np.exp(-((u - 0.5 + 0.10 * np.sin(v * 2 * np.pi * 2)) / 0.05) ** 2)
        a += hi[:, :, None] * (light - top) * 0.35
        _seams(a, u, v, dark, light, 0.45)
    elif kind == 'leather':
        # tan bomber leather: grain, sleeve seams, yokes and rubbed wear
        grain = (noise2(a.shape[1], a.shape[0], 4, 121) - 0.5) * 10
        a += grain[:, :, None]
        _seams(a, u, v, dark, light, 0.8)
        _wear(a, u, v, light)
        rub = np.exp(-((u - 0.33) / 0.10) ** 2) * np.exp(-((v - 0.50) / 0.20) ** 2)
        a += rub[:, :, None] * (light - a) * 0.16
    elif kind in ('tunic', 'woven'):
        # hand-woven cloth: basket weave plus tunic trim and heraldic diamonds
        wv = np.sin(u * 2 * np.pi * 34) * np.sin(v * 2 * np.pi * 26) * 0.5 + 0.5
        a += (wv ** 2)[:, :, None] * (light - top) * 0.20
        _seams(a, u, v, dark, light, 0.55)
        _wear(a, u, v, light)
        if kind == 'tunic':
            # pale woven trim band at the hem with a simple gold braid
            band = np.exp(-((v - 0.925) / 0.020) ** 2)
            a = a * (1 - band[:, :, None] * 0.75) + rgbc('tank') * (band[:, :, None] * 0.75)
            braid = np.exp(-((v - 0.925) / 0.004) ** 2)
            a = a * (1 - braid[:, :, None] * 0.8) + rgbc('metal') * (braid[:, :, None] * 0.8)
            dia = ((np.abs(((u * 4) % 1.0) - 0.5) + np.abs(((v * 6) % 1.0) - 0.5)) < 0.10) & (v > 0.55) & (v < 0.86)
            a[dia] = a[dia] * 0.55 + rgbc('top_accent') * 0.25
    elif kind == 'wool':
        # dark wool coat: faint herringbone and pressed seams
        hb = np.sin((u * 30 + np.abs(v - 0.5) * 18) * 2 * np.pi) * 0.5 + 0.5
        a += (hb ** 3)[:, :, None] * (light - top) * 0.12
        _seams(a, u, v, dark, light, 0.55)
        _wear(a, u, v, light)
    elif kind == 'brocade':
        # naval coat brocade: woven diamonds with muted gold thread
        wv = np.sin(u * 2 * np.pi * 28) * np.sin(v * 2 * np.pi * 22) * 0.5 + 0.5
        a += (wv ** 2)[:, :, None] * (light - top) * 0.16
        gold = np.array([201, 162, 74], dtype=np.float32)
        dia = ((np.abs(((u * 6) % 1.0) - 0.5) + np.abs(((v * 8) % 1.0) - 0.5)) < 0.085)
        a[dia] = a[dia] * 0.72 + gold * 0.22
        _seams(a, u, v, dark, light, 0.7)
        _wear(a, u, v, light)
    elif kind == 'studded':
        # punk vest: black cloth, painted patch panels, stitching and studs
        a += (noise2(a.shape[1], a.shape[0], 4, 131) - 0.5)[:, :, None] * 6
        _seams(a, u, v, dark, light, 0.5)
        for tx, ty, ww, hh, col in [(0.22, 0.30, 0.10, 0.12, (150, 42, 36)),
                                    (0.72, 0.58, 0.11, 0.09, (200, 190, 150)),
                                    (0.42, 0.82, 0.09, 0.07, (170, 60, 40))]:
            dx = ((u - tx + 0.5) % 1.0) - 0.5
            dy = ((v - ty + 0.5) % 1.0) - 0.5
            inside = (np.abs(dx) < ww) & (np.abs(dy) < hh)
            a[inside] = np.array(col, dtype=np.float32)
            border = ((np.abs(np.abs(dx) - ww) < 0.008) | (np.abs(np.abs(dy) - hh) < 0.008)) & (np.abs(dx) < ww + 0.012) & (np.abs(dy) < hh + 0.012)
            a[border] = np.array([28, 26, 24], dtype=np.float32)
    elif kind == 'jersey':
        # sports tee: fine knit, side panels and a chest stripe
        knit = np.sin(v * 2 * np.pi * 60) * 0.5 + 0.5
        a += (knit ** 2)[:, :, None] * (light - top) * 0.14
        side = (np.abs(u - 0.5) > 0.42)
        a[side] = a[side] * 0.80 + np.array([22, 24, 28], dtype=np.float32) * 0.20
        chest = np.exp(-((v - 0.26) / 0.030) ** 2)
        a = a * (1 - chest[:, :, None] * 0.6) + light * (chest[:, :, None] * 0.6)
        _seams(a, u, v, dark, light, 0.5)
    elif kind == 'plaid':
        # woven green plaid: broad bands, thin cross lines and a warm overcheck
        band_u = (np.sin(u * 2 * np.pi * 5) * 0.5 + 0.5) ** 3
        band_v = (np.sin(v * 2 * np.pi * 4) * 0.5 + 0.5) ** 3
        a += (band_u[:, :, None] * 0.45 + band_v[:, :, None] * 0.35) * (light - top)
        thin_u = (np.sin(u * 2 * np.pi * 15 + 0.4) * 0.5 + 0.5) ** 10
        thin_v = (np.sin(v * 2 * np.pi * 12 + 0.8) * 0.5 + 0.5) ** 10
        plaid = np.clip(thin_u + thin_v, 0, 1)
        a = a * (1 - plaid[:, :, None] * 0.55) + alt * (plaid[:, :, None] * 0.55)
        darkband = np.clip((1 - band_u) * 0.35 + (1 - band_v) * 0.25, 0, 0.45)
        a = a * (1 - darkband[:, :, None]) + dark * darkband[:, :, None]
    elif kind == 'floral':
        # loud holiday shirt: teal ground with big pink hibiscus and cream leaves
        flower = np.zeros_like(u)
        leaf = np.zeros_like(u)
        for tx, ty, s in [(0.16, 0.22, 1.0), (0.62, 0.65, 1.1), (0.86, 0.18, 0.8),
                          (0.34, 0.86, 0.9), (0.02, 0.72, 0.75), (0.54, 0.12, 0.7)]:
            dx = ((u - tx + 0.5) % 1.0) - 0.5
            dy = ((v - ty + 0.5) % 1.0) - 0.5
            r = np.sqrt(dx * dx + dy * dy)
            ang = np.arctan2(dy, dx)
            petal = np.clip(np.cos(ang * 5.0) * 0.5 + 0.5, 0, 1) ** 1.3
            flower = np.maximum(flower, np.exp(-((r / (0.085 * s)) ** 2)) * petal)
            lr = np.sqrt((dx - 0.12) ** 2 + (dy + 0.10) ** 2)
            leaf = np.maximum(leaf, np.exp(-((lr / (0.075 * s)) ** 2)) * 0.9)
        a = a * (1 - leaf[:, :, None] * 0.55) + np.array([214, 230, 170], dtype=np.float32) * (leaf[:, :, None] * 0.55)
        a = a * (1 - flower[:, :, None] * 0.9) + alt * (flower[:, :, None] * 0.9)
        core = np.clip(flower - 0.55, 0, 1) * 2.2
        a = a * (1 - core[:, :, None] * 0.5) + np.array([255, 224, 120], dtype=np.float32) * (core[:, :, None] * 0.5)
    elif kind == 'racing':
        # side stripes and a dark zip seam down the front
        stripe = np.exp(-(((np.abs(np.abs(u - 0.5) - 0.34)) - 0.035) / 0.018) ** 2)
        stripe += np.exp(-(((np.abs(np.abs(u - 0.5) - 0.34)) - 0.075) / 0.008) ** 2) * 0.8
        a = a * (1 - stripe[:, :, None] * 0.92) + alt * (stripe[:, :, None] * 0.92)
        seam = np.exp(-((np.abs(u - 0.5) - 0.01) / 0.006) ** 2)
        a = a * (1 - seam[:, :, None] * 0.8) + dark * (seam[:, :, None] * 0.8)
    elif kind == 'bandage':
        # overlapping plaster wraps: diagonal bands with cast texture
        wrap = np.sin((v * 7.0 + u * 1.6) * 2 * np.pi) * 0.5 + 0.5
        edge = np.clip((wrap - 0.82) / 0.18, 0, 1)
        a = a * (1 - edge[:, :, None] * 0.55) + rgbc('bandage_shade') * (edge[:, :, None] * 0.55)
        a += (noise2(a.shape[1], a.shape[0], 2, 77) - 0.5)[:, :, None] * 10
    elif kind == 'patches':
        # punk vest: dark cloth with a few torn painted patches and studs
        for tx, ty, ww, hh, col in [(0.22, 0.30, 0.11, 0.13, (150, 42, 36)),
                                    (0.72, 0.58, 0.12, 0.10, (200, 190, 150)),
                                    (0.42, 0.82, 0.10, 0.08, (170, 60, 40))]:
            dx = ((u - tx + 0.5) % 1.0) - 0.5
            dy = ((v - ty + 0.5) % 1.0) - 0.5
            inside = (np.abs(dx) < ww) & (np.abs(dy) < hh)
            a[inside] = np.array(col, dtype=np.float32)
        stud = (np.sin(u * 2 * np.pi * 9) * np.sin(v * 2 * np.pi * 7) > 0.78)
        a[stud] = rgbc('metal_light')


def _draw_pants_pattern(a, u, v, kind):
    pants = rgbc('pants')
    light = rgbc('pants_light')
    alt = rgbc('pants_accent')
    if kind == 'leaf':
        # layered leaf-suit print: pointed green leaves and pale veins
        veinn = np.abs(np.sin((u * 5.0 + v * 1.4) * 2 * np.pi))
        a += ((veinn < 0.12) & (np.sin(v * 6 * np.pi) > 0))[:, :, None] * (light - pants) * 0.7
    elif kind == 'racing':
        # matching orange racing leather: two white side bands
        stripe = np.exp(-(((np.abs(np.abs(u - 0.5) - 0.34)) - 0.035) / 0.018) ** 2)
        a = a * (1 - stripe[:, :, None] * 0.92) + alt * (stripe[:, :, None] * 0.92)
    elif kind == 'bandage':
        wrap = np.sin((v * 7.0 + u * 1.6) * 2 * np.pi) * 0.5 + 0.5
        edge = np.clip((wrap - 0.82) / 0.18, 0, 1)
        a = a * (1 - edge[:, :, None] * 0.55) + rgbc('bandage_shade') * (edge[:, :, None] * 0.55)


def _ink_signatures(img, seed=3, count=14):
    """Signatures and doodles scrawled on the cast in marker pen."""
    from PIL import ImageDraw
    w, h = img.size
    rng = np.random.default_rng(seed)
    d = ImageDraw.Draw(img, 'RGBA')
    inks = [(36, 46, 88, 175), (70, 34, 34, 165), (28, 28, 32, 170), (42, 74, 58, 150)]
    for k in range(count):
        cx = int((0.08 + 0.84 * rng.random()) * w)
        cy = int((0.10 + 0.80 * rng.random()) * h)
        ink = inks[k % len(inks)]
        scale = 1.0 + rng.random() * 0.8
        pts = []
        x = 0.0
        n = 4 + int(rng.random() * 4)
        for j in range(n):
            amp = 9 * scale * (1 if j % 2 == 0 else -0.7)
            pts.append((cx + x, cy - amp))
            pts.append((cx + x + 4 * scale, cy + 2 * scale))
            pts.append((cx + x + 8 * scale, cy + amp * 0.4))
            x += 9 * scale
        d.line(pts, fill=ink, width=2)
        if k % 4 == 0:
            d.ellipse([cx - 4, cy - 4, cx + 4, cy + 4], outline=ink, width=2)
        elif k % 5 == 0:
            d.line([(cx, cy - 12), (cx + 10, cy + 12)], fill=ink, width=2)


def make_top(w, h, seed=41):
    yy, xx = np.mgrid[0:h, 0:w]
    u = xx / w
    v = yy / h
    top = rgbc('top')
    light = rgbc('top_light')
    dark = rgbc('top_dark')
    a = np.zeros((h, w, 3), dtype=np.float32)
    a[:] = top
    kind = CFG['top_pattern']
    if kind == 'bandage':
        # overlapping plaster wraps: broad layered strips, darker overlaps and pores
        wrap = np.sin((v * 6.0 + u * 1.3) * 2 * np.pi) * 0.5 + 0.5
        edge = np.clip((wrap - 0.80) / 0.20, 0, 1)
        a = a * (1 - edge[:, :, None] * 0.62) + rgbc('bandage_shade') * (edge[:, :, None] * 0.62)
        inner = np.clip((wrap - 0.44) / 0.36, 0, 1) * np.clip((0.80 - wrap) / 0.20, 0, 1)
        a += inner[:, :, None] * (light - a) * 0.35
        pore = (noise2(w, h, 3, 77) - 0.5) * 5
        a += pore[:, :, None]
        img = paint_from_float(a)
        _ink_signatures(img, 5, 16)
        return img
    if kind in ('plaid', 'floral', 'patches', 'racing', 'helmet'):
        _draw_top_pattern(a, u, v, kind)
        return paint_from_float(a)
    # constructed cloth: broad drape folds, quiet nap and seams
    fold = np.sin((u * 1.0 + v * 2.2) * 2 * np.pi + 0.4) * 0.5 + 0.5
    fold2 = np.sin((v * 3.1 - u * 0.6) * 2 * np.pi) * 0.5 + 0.5
    f = (fold ** 5) * 0.34 + (fold2 ** 6) * 0.18
    a = a * (1 - f[:, :, None] * 0.42) + dark * (f[:, :, None] * 0.42)
    hi = (1 - fold) ** 6 * 0.18
    a += hi[:, :, None] * (light - top) * 0.9
    n1 = noise2(w, h, 3, seed) - 0.5
    n2 = noise2(w, h, 11, seed + 1) - 0.5
    a += (n1 * 4.5 + n2 * 3.5)[:, :, None]
    if kind:
        _draw_top_pattern(a, u, v, kind)
    else:
        _seams(a, u, v, dark, light, 0.5)
        _wear(a, u, v, light)
    return paint_from_float(a)


def make_rib(w, h):
    yy, xx = np.mgrid[0:h, 0:w]
    u = xx / w
    v = yy / h
    rib = np.cos(u * 2 * np.pi * 18) * 0.5 + 0.5
    base = rgbc('rib')
    light = rgbc('rib_light')
    dark = rgbc('dark')
    a = np.zeros((h, w, 3), dtype=np.float32)
    a[:] = base
    pat = CFG.get('rib_pattern')
    if pat == 'tie':
        # striped silk necktie: diagonal stripes and a woven sheen
        strip = np.sin((u * 2.0 + v * 3.0) * 2 * np.pi * 3.0) * 0.5 + 0.5
        band = (strip > 0.72).astype(np.float32)
        a = a * (1 - band[:, :, None] * 0.75) + np.array([236, 224, 202], dtype=np.float32) * (band[:, :, None] * 0.75)
        thin = np.exp(-((strip - 0.58) / 0.05) ** 2)
        a = a * (1 - thin[:, :, None] * 0.5) + dark * (thin[:, :, None] * 0.5)
        sheen = np.exp(-((u - 0.5) / 0.16) ** 2)
        a += sheen[:, :, None] * (light - base) * 0.35
        return paint_from_float(a)
    if pat == 'fleece':
        # cream shearling: soft clumped fleece
        clump = noise2(w, h, 6, 55) * 0.6 + noise2(w, h, 3, 56) * 0.4
        a += (clump - 0.5)[:, :, None] * 34
        curls = np.sin(u * 2 * np.pi * 10 + np.sin(v * 2 * np.pi * 5) * 1.4) * 0.5 + 0.5
        a += (curls ** 4)[:, :, None] * (light - base) * 0.5
        return paint_from_float(a)
    if pat == 'leather':
        a += (noise2(w, h, 4, 57) - 0.5)[:, :, None] * 12
        a += rib[:, :, None] * (light - base) * 0.25
        stitch = np.exp(-((v - 0.50) / 0.02) ** 2)
        a -= stitch[:, :, None] * 22
        return paint_from_float(a)
    if pat == 'gold':
        a += rib[:, :, None] * (light - base) * 0.35
        braid = np.sin((u * 4 + v * 2) * 2 * np.pi * 4) * 0.5 + 0.5
        a += (braid ** 3)[:, :, None] * (light - base) * 0.55
        return paint_from_float(a)
    a += rib[:, :, None] * (light - base) * 0.72
    a += (noise2(w, h, 3, 51) - 0.5)[:, :, None] * 5
    if pat == 'bandage':
        edge = np.clip((np.sin((v * 7.0 + u * 1.6) * 2 * np.pi) * 0.5 + 0.5 - 0.82) / 0.18, 0, 1)
        a = a * (1 - edge[:, :, None] * 0.5) + rgbc('bandage_shade') * (edge[:, :, None] * 0.5)
    return paint_from_float(a)


def make_tank(w, h):
    yy, xx = np.mgrid[0:h, 0:w]
    u = xx / w
    v = yy / h
    base = rgbc('tank')
    shade = rgbc('tank_shade')
    rib = np.cos(u * 2 * np.pi * 22) * 0.5 + 0.5
    a = np.zeros((h, w, 3), dtype=np.float32)
    a[:] = base
    pat = CFG['tank_pattern']
    if pat in ('shirt', 'linen', 'nurse', 'twill', 'wool', 'brocade'):
        if pat == 'shirt':
            # white dress shirt: fine vertical weave, placket stitch and collar line
            a += (rib[:, :, None] * 4.0)
            placket = np.exp(-((u - 0.5) / 0.028) ** 2)
            a -= placket[:, :, None] * 10
            stitch = np.exp(-((np.abs(u - 0.5) - 0.034) / 0.004) ** 2) * (np.sin(v * 2 * np.pi * 60) > 0.2)
            a += stitch[:, :, None] * (shade - base) * 0.8
            crease = np.exp(-((v - 0.72 - 0.05 * np.sin(u * np.pi)) / 0.014) ** 2)
            a -= crease[:, :, None] * 12
        elif pat == 'nurse':
            fold = np.sin(u * 2 * np.pi * 3 + 0.2) * 0.5 + 0.5
            a -= (fold ** 5)[:, :, None] * 20
            a += rib[:, :, None] * 3.0
            hem = np.exp(-((v - 0.94) / 0.012) ** 2)
            a -= hem[:, :, None] * 26
        elif pat == 'linen':
            a += (rib[:, :, None] * 5.0)
            slub = np.sin(v * 2 * np.pi * 46) * 0.5 + 0.5
            a += (slub ** 3)[:, :, None] * (base - shade) * 0.25
            crease = np.clip(np.sin((u * 0.5 + v * 2.0) * 2 * np.pi), 0, 1) ** 5
            a -= crease[:, :, None] * (base - shade) * 0.65
        elif pat == 'twill':
            tw = np.sin((u * 30 + v * 30) * 2 * np.pi) * 0.5 + 0.5
            a += (tw ** 3)[:, :, None] * 14
            pocket = ((np.abs(u - 0.28) < 0.10) | (np.abs(u - 0.72) < 0.10)) & (np.abs(v - 0.34) < 0.07)
            edge = pocket & ~(((np.abs(u - 0.28) < 0.092) | (np.abs(u - 0.72) < 0.092)) & (np.abs(v - 0.34) < 0.062))
            a[edge] = shade
        elif pat == 'wool':
            hb = np.sin((u * 30 + np.abs(v - 0.5) * 16) * 2 * np.pi) * 0.5 + 0.5
            a += (hb ** 3)[:, :, None] * (shade - base) * 0.4
            lace = (np.sin(u * 2 * np.pi * 18) * np.sin(v * 2 * np.pi * 14) > 0.84)
            a[lace] = a[lace] * 0.6 + rgbc('dark') * 0.4
        else:
            a += (rib[:, :, None] * 4.0)
            gold = np.array([201, 162, 74], dtype=np.float32)
            dia = ((np.abs(((u * 6) % 1.0) - 0.5) + np.abs(((v * 8) % 1.0) - 0.5)) < 0.08)
            a[dia] = a[dia] * 0.70 + gold * 0.30
            for vv in (0.2, 0.5, 0.8):
                btn = np.exp(-(((u - 0.5) / 0.02) ** 2 + ((v - vv) / 0.018) ** 2))
                a = a * (1 - btn[:, :, None]) + rgbc('metal') * btn[:, :, None]
        return paint_from_float(a)
    a += rib[:, :, None] * 8
    a += (noise2(w, h, 5, 61) - 0.5)[:, :, None] * 4
    crease = np.clip(np.sin((u * 0.5 + v * 2.0) * 2 * np.pi), 0, 1) ** 5
    a -= crease[:, :, None] * (base - shade) * 0.72
    if pat == 'plaid':
        _draw_top_pattern(a, u, v, 'plaid')
    elif pat == 'floral':
        _draw_top_pattern(a, u, v, 'floral')
    elif pat == 'stripes':
        stripe = (np.sin(u * 2 * np.pi * 12) * 0.5 + 0.5) ** 3
        a = a * (1 - stripe[:, :, None] * 0.5) + rgbc('tank_accent') * (stripe[:, :, None] * 0.5)
    return paint_from_float(a)


def _draw_pants_pattern(a, u, v, kind):
    pants = rgbc('pants')
    light = rgbc('pants_light')
    dark = rgbc('pants_dark')
    alt = rgbc('pants_accent')
    if kind == 'leaf':
        veinn = np.abs(np.sin((u * 5.0 + v * 1.4) * 2 * np.pi))
        a += ((veinn < 0.12) & (np.sin(v * 6 * np.pi) > 0))[:, :, None] * (light - pants) * 0.7
    elif kind == 'racing':
        stripe = np.exp(-(((np.abs(np.abs(u - 0.5) - 0.34)) - 0.035) / 0.018) ** 2)
        a = a * (1 - stripe[:, :, None] * 0.92) + alt * (stripe[:, :, None] * 0.92)
    elif kind == 'bandage':
        wrap = np.sin((v * 7.0 + u * 1.6) * 2 * np.pi) * 0.5 + 0.5
        edge = np.clip((wrap - 0.80) / 0.20, 0, 1)
        a = a * (1 - edge[:, :, None] * 0.58) + rgbc('bandage_shade') * (edge[:, :, None] * 0.58)
    elif kind == 'cargo':
        # cargo trousers: bellows pocket, flap, side seam and knee crease
        for cx in (0.24, 0.76):
            px = np.exp(-((u - cx) / 0.075) ** 2) * np.clip((v - 0.30) / 0.02, 0, 1) * np.clip((0.56 - v) / 0.02, 0, 1)
            a = a * (1 - px[:, :, None] * 0.25) + dark * (px[:, :, None] * 0.25)
            rim = np.exp(-((v - 0.31) / 0.012) ** 2) * (np.abs(u - cx) < 0.075)
            a = a * (1 - rim[:, :, None] * 0.6) + pants * (rim[:, :, None] * 0.6)
            btn = np.exp(-(((u - cx) / 0.012) ** 2 + ((v - 0.325) / 0.010) ** 2))
            a = a * (1 - btn[:, :, None]) + rgbc('metal') * btn[:, :, None]
    elif kind == 'suit':
        # suit trousers: sharp centre crease, slanted pocket line and cuff
        crease = np.exp(-((np.abs(u - 0.5)) / 0.010) ** 2)
        a += crease[:, :, None] * (light - pants) * 0.55
        for cx in (0.24, 0.76):
            pk = np.exp(-((v - 0.115 - 0.10 * np.abs(u - cx)) / 0.010) ** 2) * (np.abs(u - cx) < 0.075)
            a -= pk[:, :, None] * 24
        cuff = np.exp(-((v - 0.955) / 0.012) ** 2)
        a -= cuff[:, :, None] * (pants - dark) * 0.8
    elif kind == 'linen':
        weft = np.sin(v * 2 * np.pi * 40) * 0.5 + 0.5
        a += (weft ** 3)[:, :, None] * (light - pants) * 0.22
    elif kind == 'wool':
        hb = np.sin((u * 26 + np.abs(v - 0.5) * 14) * 2 * np.pi) * 0.5 + 0.5
        a += (hb ** 3)[:, :, None] * (light - pants) * 0.22
    elif kind == 'ripped':
        # torn knee panels with frayed edges over pale skin
        for cx in (0.25, 0.75):
            tear = (np.abs(u - cx) < 0.075) & (np.abs(v - 0.52) < 0.055)
            a[tear] = rgbc('skin') * 0.9
            fray = ((np.abs(np.abs(u - cx) - 0.075) < 0.012) | (np.abs(np.abs(v - 0.52) - 0.055) < 0.012)) & (np.abs(u - cx) < 0.10) & (np.abs(v - 0.52) < 0.08)
            a[fray] = a[fray] * 0.5 + rgbc('tank') * 0.5


def make_denim(w, h, seed=71):
    yy, xx = np.mgrid[0:h, 0:w]
    u = xx / w
    v = yy / h
    pants = rgbc('pants')
    light = rgbc('pants_light')
    dark = rgbc('pants_dark')
    tw = np.sin((u * 14 + v * 14) * 2 * np.pi) * 0.5 + 0.5
    tw2 = np.sin((u * 14 - v * 14) * 2 * np.pi + 0.8) * 0.5 + 0.5
    a = np.zeros((h, w, 3), dtype=np.float32)
    a[:] = pants
    kind = CFG['pants_pattern']
    if kind in ('suit', 'linen', 'wool'):
        a += (tw ** 3)[:, :, None] * (light - pants) * 0.16
    else:
        a += (tw ** 3)[:, :, None] * (light - pants) * 0.42
        a += (tw2 ** 4)[:, :, None] * (light - pants) * 0.20
    a += (noise2(w, h, 5, seed) - 0.5)[:, :, None] * 5.5
    fade = np.clip(np.sin((u * 0.8 + v * 1.5) * 2 * np.pi) * 0.5 + 0.5, 0, 1) ** 3
    a += fade[:, :, None] * (light - a) * 0.22
    crease = np.clip(np.sin((v * 4.0 - u * 0.7) * 2 * np.pi + 0.6), 0, 1) ** 7
    a -= crease[:, :, None] * (pants - dark) * 0.55
    _seams(a, u, v, dark, light, 0.55, panels=(0.5,))
    knee = np.exp(-((v - 0.50) / 0.008) ** 2)
    a -= knee[:, :, None] * (pants - dark) * 0.45
    if kind:
        _draw_pants_pattern(a, u, v, kind)
    return paint_from_float(a)


def make_shoe(w, h):
    yy, xx = np.mgrid[0:h, 0:w]
    u = xx / w
    v = yy / h
    base = rgbc('shoe')
    light = rgbc('shoe_light')
    a = np.zeros((h, w, 3), dtype=np.float32)
    a[:] = base
    a += (noise2(w, h, 4, 81) - 0.5)[:, :, None] * 7
    toe = np.clip((v - 0.72) / 0.15, 0, 1)
    a += toe[:, :, None] * (light - base) * 0.6
    side = np.clip(np.abs(u - 0.5) / 0.5, 0, 1) ** 2
    a -= side[:, :, None] * (base * 0.38) * 0.8
    seam = np.exp(-((v - 0.735) / 0.010) ** 2)
    a -= seam[:, :, None] * 30
    edge_seam = np.exp(-((np.abs(u - 0.5) - 0.44) / 0.008) ** 2) * (v > 0.18) * (v < 0.86)
    a -= edge_seam[:, :, None] * 16
    # laces with metal eyelets
    if CFG['footwear'] not in ('sandals', 'slippers'):
        lace_col = rgbc('tank') if CFG['id'] in ('crash-nurse', 'vacation-disaster') else light * 1.5
        for k in range(1, 5):
            vv = 0.28 + 0.095 * k
            bar = np.exp(-((v - vv - 0.035 * (u - 0.5)) / 0.012) ** 2) * (np.abs(u - 0.5) < 0.13)
            a = a * (1 - bar[:, :, None] * 0.75) + lace_col * (bar[:, :, None] * 0.75)
        for k in range(1, 5):
            vv = 0.28 + 0.095 * k
            for uu in (0.365, 0.635):
                eye = np.exp(-(((u - uu) / 0.022) ** 2 + ((v - vv) / 0.016) ** 2))
                a = a * (1 - eye[:, :, None] * 0.9) + rgbc('metal') * (eye[:, :, None] * 0.9)
    stripe = np.exp(-((v - 0.48) / 0.045) ** 2) * np.clip((np.sin(u * np.pi * 3) * 0.5 + 0.5), 0, 1)
    if CFG['id'] in ('jack-crash', 'throttle', 'riot-rex'):
        a = a * (1 - stripe[:, :, None] * 0.45) + light * (stripe[:, :, None] * 0.45)
    return paint_from_float(a)


def make_sole(w, h):
    yy, xx = np.mgrid[0:h, 0:w]
    u = xx / w
    v = yy / h
    base = rgbc('sole')
    a = np.zeros((h, w, 3), dtype=np.float32)
    a[:] = base
    lug = np.sin((v * 9.0 + np.abs(u - 0.5) * 3.0) * 2 * np.pi) * 0.5 + 0.5
    a -= (lug ** 6)[:, :, None] * 46
    heel = np.exp(-((v - 0.13) / 0.10) ** 2)
    a -= (heel * 0.5)[:, :, None] * 34
    gap = np.exp(-((v - 0.32) / 0.022) ** 2)
    a -= gap[:, :, None] * 28
    a += (noise2(w, h, 3, 91) - 0.5)[:, :, None] * 6
    return paint_from_float(a)


def make_metal(w, h):
    """Brushed steel / worn alloy with panel seams, rivets and edge wear."""
    yy, xx = np.mgrid[0:h, 0:w]
    u = xx / w
    v = yy / h
    base = rgbc('metal')
    light = rgbc('metal_light')
    a = np.zeros((h, w, 3), dtype=np.float32)
    a[:] = base
    streak = np.sin(v * 2 * np.pi * 34 + np.sin(u * 2 * np.pi * 3) * 0.8) * 0.5 + 0.5
    a += (streak ** 2)[:, :, None] * (light - base) * (0.55 if CFG['robot'] else 0.25)
    for vv in (0.33, 0.66):
        seam = np.exp(-((v - vv) / 0.022) ** 2)
        a -= seam[:, :, None] * 52
        ridge = np.exp(-((v - vv - 0.035) / 0.012) ** 2)
        a += ridge[:, :, None] * (light - base) * 0.55
    for uu in (0.30, 0.70):
        seam = np.exp(-((u - uu) / 0.014) ** 2) * (v < 0.33)
        a -= seam[:, :, None] * 34
    for rv in (0.12, 0.88):
        for ru in (0.16, 0.38, 0.62, 0.84):
            riv = np.exp(-(((u - ru) / 0.028) ** 2 + ((v - rv) / 0.035) ** 2))
            a += riv[:, :, None] * (light - base) * 0.75
    rng = np.random.default_rng(17)
    for _ in range(10 if CFG['robot'] else 4):
        cu = 0.1 + 0.8 * rng.random()
        cv = 0.1 + 0.8 * rng.random()
        su = (rng.random() - 0.5) * 0.006
        sv = (rng.random() - 0.5) * 0.30
        dist = np.abs((u - cu) * sv - (v - cv) * su) / (np.abs(su) + np.abs(sv) + 1e-6)
        along = (np.abs(u - cu) < 0.05) & (np.abs(v - cv) < np.abs(sv) * 0.5)
        scr = np.exp(-(dist / 0.004) ** 2) * along
        a += scr[:, :, None] * (light - a) * 0.45
    if CFG['robot']:
        # hazard stripe block painted on one lower plate
        hz = (v > 0.80) & (v < 0.90) & (u > 0.06) & (u < 0.44)
        stripe = (np.sin((u * 8 + v * 4) * 2 * np.pi) > 0) & hz
        a[stripe] = np.array([214, 168, 42], dtype=np.float32)
        a[hz & ~stripe] = np.array([24, 24, 26], dtype=np.float32)
    return paint_from_float(a)


def make_helmet(w, h):
    """Throttle: glossy racing paint, twin white stripe panels, decals, sheen."""
    yy, xx = np.mgrid[0:h, 0:w]
    u = xx / w
    v = yy / h
    base = rgbc('top')
    light = rgbc('top_light')
    dark = rgbc('top_dark')
    a = np.zeros((h, w, 3), dtype=np.float32)
    a[:] = base
    sheen = np.exp(-((u - 0.38 - 0.10 * np.sin(v * np.pi)) / 0.14) ** 2) * np.exp(-((v - 0.38) / 0.30) ** 2)
    a += sheen[:, :, None] * (light - base) * 0.55
    low = np.clip((v - 0.62) / 0.38, 0, 1)
    a -= low[:, :, None] * (base - dark) * 0.55
    for cu in (0.24, 0.76):
        band = np.exp(-((u - cu) / 0.045) ** 2)
        a = a * (1 - band[:, :, None] * 0.9) + np.array([244, 246, 248], dtype=np.float32) * (band[:, :, None] * 0.9)
    centre = np.exp(-((u - 0.50) / 0.020) ** 2)
    a = a * (1 - centre[:, :, None] * 0.8) + dark * (centre[:, :, None] * 0.8)
    seam = np.exp(-((v - 0.52) / 0.010) ** 2)
    a -= seam[:, :, None] * 22
    bu, bv = 0.14, 0.62
    r = np.sqrt(((u - bu) * 2.2) ** 2 + (v - bv) ** 2)
    ring = (r < 0.095) & (r > 0.070)
    disc = r <= 0.070
    a[ring] = np.array([24, 26, 30], dtype=np.float32)
    a[disc] = np.array([240, 238, 228], dtype=np.float32)
    chk = (v > 0.80) & (v < 0.90) & (u > 0.30) & (u < 0.62)
    cell = (((u * 14).astype(int) + (v * 18).astype(int)) % 2 == 0) & chk
    a[cell] = np.array([240, 240, 236], dtype=np.float32)
    a[chk & ~cell] = np.array([20, 22, 26], dtype=np.float32)
    return paint_from_float(a)


def make_visor(w, h):
    """Smoked visor glass: deep tint with a broad painted reflection sweep."""
    yy, xx = np.mgrid[0:h, 0:w]
    u = xx / w
    v = yy / h
    a = np.zeros((h, w, 3), dtype=np.float32)
    a[:] = np.array([20, 26, 34], dtype=np.float32)
    a += (v[:, :, None] ** 1.5) * np.array([16, 18, 22], dtype=np.float32)
    ref = np.exp(-((u * 1.0 + v * 0.55 - 0.44) / 0.075) ** 2)
    ref2 = np.exp(-((u + v * 0.55 - 0.74) / 0.030) ** 2) * 0.6
    a += (ref + ref2)[:, :, None] * np.array([110, 150, 178], dtype=np.float32)
    bounce = np.clip((v - 0.72) / 0.28, 0, 1) ** 2
    a += bounce[:, :, None] * np.array([40, 84, 104], dtype=np.float32) * 0.45
    return paint_from_float(a)


def make_sash(w, h):
    """Crimson woven captain's sash with gold stripes."""
    yy, xx = np.mgrid[0:h, 0:w]
    u = xx / w
    v = yy / h
    a = np.zeros((h, w, 3), dtype=np.float32)
    a[:] = np.array([146, 30, 42], dtype=np.float32)
    weave = np.sin((u * 2 + v) * 2 * np.pi * 14) * 0.5 + 0.5
    a += (weave ** 3)[:, :, None] * np.array([34, 12, 10], dtype=np.float32)
    for vv in (0.18, 0.82):
        seam = np.exp(-((v - vv) / 0.035) ** 2)
        a = a * (1 - seam[:, :, None] * 0.85) + np.array([201, 162, 74], dtype=np.float32) * (seam[:, :, None] * 0.85)
    return paint_from_float(a)


def make_normal_map():
    """Normal map aligned with the atlas: fabric weave, rib, denim, hair, sole."""
    height = np.zeros((H, W), dtype=np.float32)
    yy, xx = np.mgrid[0:H, 0:W]

    def region_slice(name):
        x0, y0, x1, y1 = REGIONS[name]
        return (slice(y0, y1), slice(x0, x1)), (x1 - x0, y1 - y0)

    sl, (w, h) = region_slice('hoodie')
    u = (xx[sl] - REGIONS['hoodie'][0]) / w
    v = (yy[sl] - REGIONS['hoodie'][1]) / h
    f = np.sin((u * 1.0 + v * 2.2) * 2 * np.pi + 0.4) * 0.30 + (noise2(w, h, 3, 5) - 0.5) * 0.35
    height[sl] = f * 0.14

    sl, (w, h) = region_slice('rib')
    u = (xx[sl] - REGIONS['rib'][0]) / w
    height[sl] = np.cos(u * 2 * np.pi * 18) * 0.20

    sl, (w, h) = region_slice('tank')
    u = (xx[sl] - REGIONS['tank'][0]) / w
    height[sl] = np.cos(u * 2 * np.pi * 22) * 0.10

    sl, (w, h) = region_slice('denim')
    u = (xx[sl] - REGIONS['denim'][0]) / w
    v = (yy[sl] - REGIONS['denim'][1]) / h
    height[sl] = (np.sin((u * 14 + v * 14) * 2 * np.pi) * 0.045
                  + np.sin((u * 14 - v * 14) * 2 * np.pi + 0.8) * 0.025)

    sl, (w, h) = region_slice('hair')
    u = (xx[sl] - REGIONS['hair'][0]) / w
    v = (yy[sl] - REGIONS['hair'][1]) / h
    wob = 0.025 * np.sin(v * 2 * np.pi * 2 + 0.8)
    height[sl] = np.sin((u + wob) * 2 * np.pi * 22) * 0.14 + np.sin((u + wob * 1.7) * 2 * np.pi * 11) * 0.05

    sl, (w, h) = region_slice('sole')
    v = (yy[sl] - REGIONS['sole'][1]) / h
    height[sl] = np.sin(v * 2 * np.pi * 8) * 0.14

    sl, (w, h) = region_slice('shoe')
    height[sl] = (noise2(w, h, 2, 6) - 0.5) * 0.08

    sl, (w, h) = region_slice('helmet')
    u = (xx[sl] - REGIONS['helmet'][0]) / w
    v = (yy[sl] - REGIONS['helmet'][1]) / h
    height[sl] = np.exp(-((u - 0.50) / 0.012) ** 2) * 0.22 - np.exp(-((v - 0.52) / 0.006) ** 2) * 0.14 \
        + np.exp(-((np.abs(u - 0.24) / 0.030) ** 2)) * 0.10 + np.exp(-((np.abs(u - 0.76) / 0.030) ** 2)) * 0.10

    sl, (w, h) = region_slice('visor')
    height[sl] = 0.0

    sl, (w, h) = region_slice('sash')
    v = (yy[sl] - REGIONS['sash'][1]) / h
    height[sl] = (np.sin((np.arange(REGIONS['sash'][2] - REGIONS['sash'][0])[None, :] * 0.35 + v * 9.0) * 2 * np.pi) * 0.12)

    sl, (w, h) = region_slice('metal')
    u = (xx[sl] - REGIONS['metal'][0]) / w
    v = (yy[sl] - REGIONS['metal'][1]) / h
    height[sl] = (np.sin(v * 2 * np.pi * 34) * 0.05 + np.exp(-((v - 0.33) / 0.02) ** 2) * -0.35
                  + np.exp(-((v - 0.66) / 0.02) ** 2) * -0.35
                  + (np.exp(-(((u - 0.16) / 0.028) ** 2 + ((v - 0.12) / 0.035) ** 2)) * 0.4)
                  + (np.exp(-(((u - 0.84) / 0.028) ** 2 + ((v - 0.88) / 0.035) ** 2)) * 0.4))

    sl, (w, h) = region_slice('face')
    height[sl] = (noise2(w, h, 3, 7) - 0.5) * 0.012

    sl, (w, h) = region_slice('skin')
    height[sl] = (noise2(w, h, 3, 8) - 0.5) * 0.030

    dx = np.gradient(height, axis=1) * 7.0
    dy = np.gradient(height, axis=0) * 7.0
    nx = -dx
    ny = dy
    nz = np.ones_like(height)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    nx, ny, nz = nx / ln, ny / ln, nz / ln
    rgb = np.stack([(nx * 0.5 + 0.5) * 255, (ny * 0.5 + 0.5) * 255, (nz * 0.5 + 0.5) * 255], axis=-1)
    return Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), 'RGB')


def build_atlas():
    atlas = Image.new('RGB', (W, H), (80, 80, 80))

    def put(name, img):
        x0, y0, x1, y1 = REGIONS[name]
        atlas.paste(img.resize((x1 - x0, y1 - y0), Image.Resampling.LANCZOS), (x0, y0))

    put('face', make_face_region(512, 512))
    put('skin', make_skin_region(256, 256))
    put('nose', make_skin_region(128, 128, warm=True))
    put('lips', make_lips(128, 128))
    put('eyes', make_eye_region(128, 128))
    put('brow', make_swatch(CFG['brow'], 128, 128, 101, 5, False))
    put('hoodie', make_top(384, 256))
    put('rib', make_rib(128, 256))
    put('tank', make_tank(256, 128))
    put('denim', make_denim(256, 256))
    put('shoe', make_shoe(128, 128))
    put('sole', make_sole(128, 128))
    put('metal', make_metal(128, 64))
    put('nail', make_swatch(CFG['nail'], 64, 64, 121, 6, False))
    put('dark', make_swatch(CFG['dark'], 128, 128, 131, 8, False))
    put('hair', make_hair(512, 256, 31, 0.22, 'hair'))
    put('hair2', make_hair(256, 128, 37, 0.50, 'hair2'))
    put('helmet', make_helmet(256, 256))
    put('visor', make_visor(256, 128))
    put('sash', make_sash(128, 128))

    base_png = io.BytesIO()
    atlas.save(base_png, format='PNG', optimize=True)
    normal = make_normal_map()
    norm_png = io.BytesIO()
    normal.save(norm_png, format='PNG', optimize=True)
    return base_png.getvalue(), norm_png.getvalue(), atlas, normal
