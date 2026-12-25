"""Painted 1024 px atlas and normal map for the Phase 2 Noah / Riot Rex models.

Layout (pixels, origin top-left):
  body    (0, 0, 768, 768)     Quaternius skin/face texture, repainted
  hoodie  (768, 0, 1024, 256)  Noah hoodie fabric
  denim   (768, 256, 1024, 512) jeans / punk trousers
  leather (768, 512, 1024, 704) Riot vest leather
  shoe    (768, 704, 1024, 832) sneaker / boot upper
  sole    (768, 832, 1024, 896) rubber sole
  rib     (768, 896, 1024, 960) ribbed knit cuffs and hem
  metal   (768, 960, 1024, 1024) buckles, studs, chain (dark frame sub-rect)
  hair    (0, 768, 256, 1024)  hair strands (brows use a dark sub-rect)
  tank    (256, 768, 512, 1024) tee / red lining + bandage wraps
  eyes    (512, 768, 576, 832) eye texture
  skin    (576, 768, 768, 1024) custom neck / shoulder skin (stubble sub-rect)
"""
import io
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from hero_v2_base import QDIR

W = H = 1024
BODY = (0, 0, 768, 768)
REGIONS = {
    'body': BODY,
    'hoodie': (768, 0, 1024, 256),
    'denim': (768, 256, 1024, 512),
    'leather': (768, 512, 1024, 704),
    'shoe': (768, 704, 1024, 832),
    'sole': (768, 832, 1024, 896),
    'rib': (768, 896, 1024, 960),
    'metal': (768, 960, 1024, 1024),
    'hair': (0, 768, 256, 1024),
    'tank': (256, 768, 512, 1024),
    'eyes': (512, 768, 576, 832),
    'skin': (576, 768, 768, 1024),
}
BROW_RECT = (0, 960, 64, 1024)       # dark eyebrow sub-rect inside hair
STUBBLE_RECT = (576, 768, 640, 832)  # shaved scalp sub-rect inside skin
FRAME_RECT = (896, 960, 1024, 1024)  # dark gunmetal frame sub-rect inside metal
REGIONS['frame'] = FRAME_RECT


def uv(region, u, v):
    x0, y0, x1, y1 = REGIONS[region]
    u = min(0.9999, max(0.0, float(u)))
    v = min(0.9999, max(0.0, float(v)))
    return ((x0 + u * (x1 - x0)) / W, (y0 + v * (y1 - y0)) / H)


def uv_body(u, v):
    return (u * 0.75, v * 0.75)


def _uv_rect(rect, u, v):
    x0, y0, x1, y1 = rect
    u = min(0.9999, max(0.0, float(u)))
    v = min(0.9999, max(0.0, float(v)))
    return ((x0 + u * (x1 - x0)) / W, (y0 + v * (y1 - y0)) / H)


def uv_brow(u, v):
    return _uv_rect(BROW_RECT, u, v)


def uv_stubble(u, v):
    return _uv_rect(STUBBLE_RECT, u, v)


def uv_frame(u, v):
    return _uv_rect(FRAME_RECT, u, v)


def uv_eye(u, v):
    return _uv_rect(REGIONS['eyes'], u, v)


def _noise(shape, seed, scale=1.0):
    rng = np.random.default_rng(seed)
    h, w = shape
    small = rng.random((max(2, int(h / max(1, scale))), max(2, int(w / max(1, scale)))))
    im = Image.fromarray((small * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
    return np.asarray(im, dtype=np.float32) / 255.0


def _blur(arr, radius):
    im = Image.fromarray(np.clip(arr * 255, 0, 255).astype(np.uint8))
    return np.asarray(im.filter(ImageFilter.GaussianBlur(radius)), dtype=np.float32) / 255.0


def _normal_from_height(height, strength=1.0):
    gy, gx = np.gradient(height)
    nx = -gx * strength
    ny = gy * strength
    nz = np.ones_like(height)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    nx, ny, nz = nx / ln, ny / ln, nz / ln
    rgb = np.stack([(nx * 0.5 + 0.5), (ny * 0.5 + 0.5), (nz * 0.5 + 0.5)], axis=-1)
    return (np.clip(rgb, 0, 1) * 255).astype(np.uint8)


def _put_region(base, normal, region, rgb, height=None, normal_strength=1.0):
    x0, y0, x1, y1 = REGIONS[region]
    w, h = x1 - x0, y1 - y0
    im = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).resize((w, h), Image.LANCZOS)
    base.paste(im, (x0, y0))
    if height is not None:
        nrm = _normal_from_height(height, normal_strength)
        normal.paste(Image.fromarray(nrm), (x0, y0))
    else:
        normal.paste(Image.new('RGB', (w, h), (128, 128, 255)), (x0, y0))


def _recolor_skin(img, tint, sat=1.0):
    a = np.asarray(img, dtype=np.float32) / 255.0
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mask = np.clip((r - b) * 4.0, 0, 1) * np.clip((r - 0.18) * 4.0, 0, 1)
    mask = _blur(mask, 1.2)
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    gray = np.stack([lum, lum, lum], axis=-1)
    a = gray + (a - gray) * sat
    a[..., 0] *= 1.0 + (tint[0] - 1.0) * mask
    a[..., 1] *= 1.0 + (tint[1] - 1.0) * mask
    a[..., 2] *= 1.0 + (tint[2] - 1.0) * mask
    return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))


def _paint_face(img, char):
    d = ImageDraw.Draw(img, 'RGBA')
    S = 768.0

    def P(u, v):
        return (u * S, v * S)

    # Soft cheek warmth, kept light so the face stays clean.
    for cu, cv in ((0.124, 0.262), (0.248, 0.262)):
        cx, cy = P(cu, cv)
        col = (214, 118, 100, 26) if char == 'noah' else (150, 88, 70, 18)
        d.ellipse((cx - 26, cy - 18, cx + 26, cy + 18), fill=col)

    # Lighten the eye sockets so the eyes read bright and open.
    skin = img.getpixel((int(0.102 * S), int(0.258 * S)))
    if isinstance(skin, tuple) and len(skin) == 3:
        skin = tuple(int(c) for c in skin)
    else:
        skin = (178, 136, 108) if char == 'noah' else (160, 120, 94)
    for eu, ev in ((0.146, 0.202), (0.227, 0.202)):
        ex, ey = P(eu, ev)
        d.ellipse((ex - 26, ey - 13, ex + 26, ey + 13), fill=skin + (105,))
        d.ellipse((ex - 20, ey - 9, ex + 20, ey + 9), fill=tuple(min(255, c + 6) for c in skin) + (95,))

    # Mouth: cover the old realistic lips with skin, then paint a clean
    # stylised mouth on a supersampled layer so the curves stay smooth.
    mx, my = P(0.186, 0.264)
    d.ellipse((mx - 46, my - 18, mx + 46, my + 18), fill=skin + (255,))
    d.ellipse((mx - 38, my - 14, mx + 38, my + 14), fill=tuple(min(255, c + 6) for c in skin) + (255,))

    SS = 4
    x0, y0 = int(mx - 50), int(my - 28)
    mw, mh = 100, 56
    mo = Image.new('RGBA', (mw * SS, mh * SS), (0, 0, 0, 0))
    md = ImageDraw.Draw(mo)

    def M(x, y):
        return ((x - x0) * SS, (y - y0) * SS)

    def mdot(cxp, cyp, r):
        px, py = M(cxp, cyp)
        r *= SS
        md.ellipse((px - r, py - r, px + r, py + r), fill=(255, 255, 255, 255))

    if char == 'noah':
        lip_up = (184, 124, 114, 225)
        lip_lo = (196, 138, 128, 230)
        # Thin upper lip with a soft cupid's bow.
        for cxp, cyp, rx, ry in ((mx - 12, my - 6, 11, 4), (mx + 12, my - 6, 11, 4),
                                 (mx, my - 5.5, 10, 4)):
            px, py = M(cxp, cyp)
            md.ellipse((px - rx * SS, py - ry * SS, px + rx * SS, py + ry * SS), fill=lip_up)
        # Full lower lip.
        px, py = M(mx, my + 4)
        md.ellipse((px - 18 * SS, py - 5.8 * SS, px + 18 * SS, py + 5.8 * SS), fill=lip_lo)
        px, py = M(mx - 2, my + 4)
        md.ellipse((px - 9 * SS, py - 2.2 * SS, px + 9 * SS, py + 2.2 * SS), fill=(212, 152, 140, 95))
        # Smile line.
        pts = [M(mx - 25, my - 2), M(mx - 13, my + 1), M(mx, my + 2), M(mx + 13, my + 1), M(mx + 25, my - 2)]
        md.line(pts, fill=(84, 42, 36, 225), width=2 * SS)
        for cxp in (mx - 25, mx + 25):
            px, py = M(cxp, my - 3)
            md.ellipse((px - 1.6 * SS, py - 1.6 * SS, px + 1.6 * SS, py + 1.6 * SS), fill=(84, 42, 36, 190))
        # Chin shadow.
        px, py = M(mx, my + 16)
        md.ellipse((px - 12 * SS, py - 3 * SS, px + 12 * SS, py + 3 * SS), fill=(118, 74, 56, 26))
    else:
        lip = (128, 72, 68, 240)
        lip_lo = (156, 92, 84, 240)
        # Upper and lower lips.
        px, py = M(mx, my - 5)
        md.ellipse((px - 24 * SS, py - 5 * SS, px + 24 * SS, py + 5 * SS), fill=lip)
        px, py = M(mx, my + 6)
        md.ellipse((px - 22 * SS, py - 6 * SS, px + 22 * SS, py + 6 * SS), fill=lip_lo)
        # Dark mouth interior.
        px, py = M(mx, my + 0.5)
        md.ellipse((px - 19 * SS, py - 7 * SS, px + 19 * SS, py + 7 * SS), fill=(44, 20, 22, 255))
        # Upper teeth row (five teeth).
        for i in range(5):
            tx0 = mx - 15 + i * 6.2
            tx1 = tx0 + 5.4
            ty0 = my - 5.6 + abs(i - 2) * 0.35
            p0 = M(tx0, ty0)
            p1 = M(tx1, my - 1.2)
            md.rectangle((p0[0], p0[1], p1[0], p1[1]), fill=(226, 219, 205, 255))
            p2 = M(tx0 + 2.7, ty0)
            p3 = M(tx0 + 2.7, my - 1.2)
            md.line((p2, p3), fill=(194, 186, 172, 110), width=SS)
        # Tongue hint.
        px, py = M(mx, my + 4.2)
        md.ellipse((px - 9 * SS, py - 2.2 * SS, px + 9 * SS, py + 2.2 * SS), fill=(124, 46, 50, 200))
        # Upper lip line and lower lip highlight.
        pts = [M(mx - 22, my - 2), M(mx - 11, my - 6.5), M(mx, my - 8), M(mx + 11, my - 6.5), M(mx + 22, my - 2)]
        md.line(pts, fill=(84, 40, 40, 210), width=int(round(1.5 * SS)))
        px, py = M(mx - 4, my + 9)
        md.ellipse((px - 10 * SS, py - 2 * SS, px + 10 * SS, py + 2 * SS), fill=(192, 126, 116, 90))

    mo = mo.resize((mw, mh), Image.LANCZOS)
    img.paste(mo, (x0, y0), mo)

    if char == 'noah':
        # Fine freckles across the nose bridge and cheeks.
        rng = np.random.default_rng(7)
        for _ in range(44):
            u = rng.uniform(0.115, 0.257)
            v = rng.uniform(0.212, 0.258)
            x, y = P(u, v)
            r = rng.uniform(0.6, 1.2)
            d.ellipse((x - r, y - r, x + r, y + r), fill=(122, 78, 54, rng.integers(34, 64)))
        # Soft smile creases beside the mouth.
        d.arc((mx - 34, my - 16, mx - 16, my + 10), 300, 60, fill=(126, 78, 60, 30), width=2)
        d.arc((mx + 16, my - 16, mx + 34, my + 10), 120, 240, fill=(126, 78, 60, 30), width=2)
    else:
        # Thin scar over the right brow and cheek.
        pts = [P(0.231, 0.168), P(0.236, 0.190), P(0.241, 0.214), P(0.244, 0.236)]
        d.line(pts, fill=(112, 64, 54, 70), width=2)
        d.line(pts, fill=(220, 172, 156, 90), width=1)
    return img


def _paint_body(char):
    src = Image.open(os.path.join(QDIR, 'T_Superhero_Male_Dark.png')).convert('RGB')
    src = src.resize((768, 768), Image.LANCZOS)
    if char == 'noah':
        img = _recolor_skin(src, (1.02, 1.00, 0.98), sat=0.86)
        img = Image.fromarray(np.clip(np.asarray(img, dtype=np.float32) * 1.08, 0, 255).astype(np.uint8))
    else:
        img = _recolor_skin(src, (0.98, 0.96, 0.92), sat=0.96)
    # Soften the realistic wrinkle shading so the face reads cleaner and younger.
    img = img.filter(ImageFilter.GaussianBlur(2.5))
    img = _paint_face(img, char)
    return img


def _paint_hoodie(char):
    h, w = 256, 256
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    base = np.zeros((h, w, 3), np.float32)
    if char == 'noah':
        base[:] = (36, 42, 54)
        # Soft vertical drape folds, kept low-contrast so the cloth reads smooth.
        folds = 0.5 + 0.5 * np.sin(xx * 0.060 + np.sin(yy * 0.024) * 1.0)
        folds = _blur(folds, 7.0)
        fine = _noise((h, w), 11, 3.0) * 0.025 + _noise((h, w), 12, 9.0) * 0.03
        shade = 0.94 + 0.09 * folds + fine
        base *= shade[..., None]
        # Centre zip shadow and subtle edge highlights.
        base[:, 126:130] *= 0.84
        base[:, 122:124] += 7
        base[:, 132:134] += 5
        # Soft chest highlight.
        base += (np.clip(1.0 - yy / 120.0, 0, 1) * 5)[..., None] * np.array([1.0, 0.95, 0.85])
        # Faint sleeve/elbow folds in the lower half of the cloth.
        for cy, amp in ((150, 0.05), (176, 0.04), (205, 0.035)):
            band = np.exp(-((yy - cy) / 3.0) ** 2) * (0.5 + 0.5 * np.sin(xx * 0.09 + cy * 0.2))
            base *= (1.0 - amp * band)[..., None]
    else:
        base[:] = (30, 30, 34)
        grain = _noise((h, w), 21, 2.0) * 0.07 + _noise((h, w), 22, 6.0) * 0.06
        base *= (0.92 + grain)[..., None]
    height = _blur(_noise((h, w), 31, 3.0), 1.0) * 0.35 + _blur(_noise((h, w), 32, 8.0), 1.5) * 0.25 + 0.25
    return base, height


def _paint_denim(char):
    h, w = 256, 256
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    twill = 0.5 + 0.5 * np.sin((xx + yy) * 0.85)
    twill = _blur(twill, 0.6)
    mott = _noise((h, w), 41, 8.0) * 0.55 + _noise((h, w), 42, 2.5) * 0.45
    base = np.zeros((h, w, 3), np.float32)
    if char == 'noah':
        base[:] = (42, 64, 100)
        fade = np.clip(1.0 - np.abs(xx - 128) / 150.0, 0, 1) * 0.12
        base *= (0.95 + 0.04 * twill + 0.10 * mott + fade)[..., None]
        # Subtle dark side seams instead of bright dashed topstitching.
        for sx in (22, 234):
            base[:, sx:sx + 2] *= 0.82
    else:
        base[:] = (30, 31, 36)
        base *= (0.94 + 0.05 * twill + 0.11 * mott)[..., None]
        for sx in (22, 234):
            base[:, sx:sx + 2] *= 0.82
        # Solid ripped knees with frayed dark edges and a few loose threads.
        def tear(cx, cy, rx, ry):
            for y in range(max(0, int(cy - ry - 6)), min(h, int(cy + ry + 7))):
                for x in range(w):
                    dx = abs(x - cx)
                    if cx in (0,):
                        dx = min(dx, w - dx)
                    dy = y - cy
                    wob = 0.94 + 0.04 * np.sin(x * 0.33 + cx * 0.1) + 0.03 * np.sin(y * 0.71)
                    rr = np.sqrt((dx / (rx * wob)) ** 2 + (dy / (ry * wob)) ** 2)
                    if rr < 0.90:
                        base[y, x] = np.array([190, 145, 114]) * (0.84 + 0.16 * (1 - rr))
                    elif rr < 1.10:
                        base[y, x] = (22, 19, 19)
            for ty in (cy - ry * 0.25, cy + ry * 0.30):
                for x in range(w):
                    dx = abs(x - cx)
                    if cx == 0:
                        dx = min(dx, w - dx)
                    if dx < rx * 0.95 and (x // 3 + int(ty)) % 5 != 0:
                        base[int(ty), x] = (88, 92, 102)
        tear(0, 119, 22, 15)
        tear(128, 119, 18, 11)
    # Soft wear: thigh fade, knee whiskers and a darker knee shadow.
    fade = np.exp(-((yy - 70.0) / 34.0) ** 2) * 0.10 + np.exp(-((yy - 119.0) / 26.0) ** 2) * 0.06
    base *= (1.0 + fade)[..., None]
    for cy, amp in ((111, 0.055), (119, 0.045), (127, 0.035)):
        band = np.exp(-((yy - cy) / 2.2) ** 2) * (0.5 + 0.5 * np.sin(xx * 0.11 + cy * 0.3))
        base *= (1.0 + amp * band)[..., None]
    knee = np.exp(-((yy - 119.0) / 7.0) ** 2) * 0.06
    base *= (1.0 - knee)[..., None]
    height = twill * 0.22 + mott * 0.25 + 0.25
    return base, height


def _paint_leather(char):
    h, w = 192, 256
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    grain = _noise((h, w), 61, 2.0) * 0.6 + _noise((h, w), 62, 5.0) * 0.4
    crease = 0.5 + 0.5 * np.sin(xx * 0.06 + np.sin(yy * 0.045) * 1.8)
    base = np.zeros((h, w, 3), np.float32)
    base[:] = (28, 28, 32)
    base *= (0.86 + 0.20 * grain + 0.10 * crease)[..., None]
    rng = np.random.default_rng(63)
    for _ in range(24):
        x, y = rng.integers(0, w), rng.integers(0, h)
        base[y:y + rng.integers(1, 3), x:x + rng.integers(4, 14)] += rng.integers(10, 22)
    for sy in (34, 158):
        for x in range(0, w, 9):
            base[sy:sy + 2, x:x + 5] = (138, 126, 104)
    height = grain * 0.45 + crease * 0.25 + 0.25
    return base, height


def _paint_shoe(char):
    h, w = 128, 256
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    grain = _noise((h, w), 71, 2.0) * 0.6 + _noise((h, w), 72, 5.0) * 0.4
    base = np.zeros((h, w, 3), np.float32)
    if char == 'noah':
        base[:] = (34, 36, 42)
        base *= (0.88 + 0.18 * grain)[..., None]
        base[:, 128:] = np.array([204, 200, 188]) * (0.90 + 0.12 * grain[:, 128:, None])
        weave = 0.5 + 0.5 * np.sin(xx * 0.9) * np.sin(yy * 0.9)
        base[:, :128] *= (0.96 + 0.07 * weave[:, :128, None])
        for sy in (22, 96):
            for x in range(0, 128, 8):
                base[sy:sy + 2, x:x + 4] = (160, 156, 144)
        base[54:62, 10:118] = (184, 180, 168)
    else:
        base[:] = (26, 25, 28)
        base *= (0.86 + 0.22 * grain)[..., None]
        rng = np.random.default_rng(73)
        for _ in range(18):
            x, y = rng.integers(0, w), rng.integers(0, h)
            base[y:y + 2, x:x + rng.integers(6, 18)] += rng.integers(14, 32)
        for sy in (30, 86):
            for x in range(0, w, 9):
                base[sy:sy + 2, x:x + 5] = (134, 122, 100)
    height = grain * 0.35 + 0.25
    return base, height


def _paint_sole(char):
    h, w = 64, 256
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    base = np.zeros((h, w, 3), np.float32)
    if char == 'noah':
        base[:] = (206, 202, 190)
        base *= (0.90 + 0.12 * _noise((h, w), 81, 3.0))[..., None]
        for x in range(0, w, 16):
            base[:, x:x + 3] *= 0.68
        base[:8] *= 0.78
    else:
        base[:] = (30, 30, 32)
        base *= (0.86 + 0.16 * _noise((h, w), 82, 3.0))[..., None]
        for x in range(0, w, 14):
            base[:, x:x + 3] *= 0.62
        base[:8] *= 0.76
    height = 0.5 + 0.5 * np.sin(xx * 0.4)
    return base, height


def _paint_rib(char):
    h, w = 64, 256
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    rib = 0.5 + 0.5 * np.sin(xx * 0.75)
    base = np.zeros((h, w, 3), np.float32)
    base[:] = (36, 40, 48) if char == 'noah' else (28, 28, 32)
    base *= (0.78 + 0.28 * rib + 0.06 * _noise((h, w), 91, 2.0))[..., None]
    height = rib * 0.7 + 0.2
    return base, height


def _paint_metal(char):
    h, w = 64, 256
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    streak = 0.5 + 0.5 * np.sin(yy * 0.5 + np.sin(xx * 0.05) * 1.5)
    base = np.zeros((h, w, 3), np.float32)
    base[:] = (88, 94, 104)
    base *= (0.78 + 0.30 * streak + 0.08 * _noise((h, w), 101, 2.0))[..., None]
    rng = np.random.default_rng(102)
    for _ in range(14):
        x, y = rng.integers(0, w), rng.integers(0, h)
        base[y:y + 1, x:x + rng.integers(8, 26)] = (172, 178, 188)
    height = streak * 0.35 + 0.25
    return base, height


def _paint_hair(char):
    h, w = 256, 256
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    broad = _blur(_noise((h, w), 110, 7.0), 2.0)
    strands = _blur(_noise((h, w), 111, 3.0), 0.7) * 0.65 + broad * 0.35
    fine = _noise((h, w), 112, 1.4)
    base = np.zeros((h, w, 3), np.float32)
    if char == 'noah':
        dark = np.array([36, 24, 16], np.float32)
        light = np.array([92, 60, 36], np.float32)
        t = np.clip(0.30 + 0.38 * strands + 0.32 * fine, 0, 1)
        base = dark + (light - dark) * t[..., None]
        base *= (0.82 + 0.18 * np.clip(yy / 90.0, 0, 1))[..., None]
    else:
        dark = np.array([74, 12, 14], np.float32)
        light = np.array([184, 40, 32], np.float32)
        t = np.clip(0.26 + 0.44 * strands + 0.30 * fine, 0, 1)
        base = dark + (light - dark) * t[..., None]
        base += (np.clip((yy - 150) / 106.0, 0, 1) * 20)[..., None] * np.array([1.0, 0.35, 0.25])
    height = strands * 0.45 + fine * 0.25 + 0.25
    return base, height


def _paint_tank(char):
    h, w = 256, 256
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    base = np.zeros((h, w, 3), np.float32)
    if char == 'noah':
        base[:] = (206, 200, 186)
        heather = _noise((h, w), 121, 2.0) * 0.5 + _noise((h, w), 122, 6.0) * 0.5
        folds = 0.5 + 0.5 * np.sin(xx * 0.08 + np.sin(yy * 0.035) * 1.2)
        base *= (0.90 + 0.10 * heather + 0.08 * folds)[..., None]
        for sy in (18, 238):
            for x in range(0, w, 9):
                base[sy:sy + 2, x:x + 5] = (150, 144, 132)
    else:
        # Top half: red vest lining with black stitched patches.
        base[:] = (142, 26, 28)
        grain = _noise((h, w), 123, 2.0) * 0.5 + _noise((h, w), 124, 6.0) * 0.5
        base *= (0.86 + 0.22 * grain)[..., None]
        for cx, cy, r in ((70, 62, 30), (176, 58, 34)):
            d = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
            base[d < r] = np.array([32, 30, 32])
            edge = (d > r - 3) & (d < r + 2)
            base[edge] = np.array([176, 150, 104])
        # Bottom half: off-white bandage wraps for wrists.
        band = np.zeros((h, w, 3), np.float32)
        band[:] = (150, 140, 122)
        band *= (0.88 + 0.12 * _noise((h, w), 126, 2.0))[..., None]
        wrap = (np.sin((xx + yy) * 0.20) > 0.45)
        band[wrap] *= 0.78
        base[128:] = band[128:]
    height = _noise((h, w), 125, 2.0) * 0.25 + 0.25
    return base, height


def _paint_skin(char):
    h, w = 256, 192
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    base = np.zeros((h, w, 3), np.float32)
    if char == 'noah':
        base[:] = (178, 136, 108)
    else:
        base[:] = (160, 120, 94)
    shade = 0.92 + 0.10 * np.sin(yy * 0.035 + 0.5) + 0.04 * _noise((h, w), 131, 4.0)
    base *= shade[..., None]
    height = _noise((h, w), 132, 3.0) * 0.15 + 0.35
    return base, height


def _paint_eyes(char):
    S = 256
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    cx = cy = (S - 1) / 2.0
    dx = (xx - cx) / S
    dy = (yy - cy) / S
    r = np.sqrt(dx * dx + dy * dy)

    # Bright sclera with soft edge shading and warm outer corners.
    img = np.zeros((S, S, 3), np.float32)
    img[:] = (247, 244, 238)
    img *= (1.0 - 0.24 * np.clip((r - 0.25) / 0.28, 0, 1))[..., None]
    pink = np.clip((r - 0.33) / 0.14, 0, 1) * 0.22
    img = img * (1 - pink[..., None]) + np.array([214, 152, 142], np.float32) * pink[..., None]

    # Large iris.
    ir = 0.235
    if char == 'noah':
        inner = np.array([198, 140, 62], np.float32)
        outer = np.array([74, 40, 18], np.float32)
    else:
        inner = np.array([170, 220, 238], np.float32)
        outer = np.array([42, 74, 98], np.float32)
    t = np.clip((r - 0.075) / (ir - 0.075), 0, 1)
    iris_col = inner + (outer - inner) * t[..., None]
    # Radial iris streaks.
    ang = np.arctan2(dy, dx)
    streaks = 0.92 + 0.08 * np.sin(ang * 22.0 + r * 40.0)
    iris_col *= streaks[..., None]
    m = np.clip((ir - r) / 0.010, 0, 1)
    img = img * (1 - m[..., None]) + iris_col * m[..., None]
    # Dark limbal ring.
    ring = np.exp(-((r - ir) / 0.010) ** 2)
    img *= (1 - 0.55 * ring)[..., None]
    # Pupil.
    pr = 0.092
    pm = np.clip((pr - r) / 0.008, 0, 1)
    img = img * (1 - pm[..., None])

    # Highlights.
    hx = xx - (cx - S * 0.060)
    hy = yy - (cy - S * 0.065)
    hr = np.sqrt(hx * hx + hy * hy)
    hm = np.clip((S * 0.042 - hr) / (S * 0.010), 0, 1)
    img = img * (1 - hm[..., None]) + 255.0 * hm[..., None]
    hx2 = xx - (cx + S * 0.050)
    hy2 = yy - (cy + S * 0.045)
    hr2 = np.sqrt(hx2 * hx2 + hy2 * hy2)
    hm2 = np.clip((S * 0.018 - hr2) / (S * 0.006), 0, 1)
    img = img * (1 - hm2[..., None]) + 236.0 * hm2[..., None]
    return Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).resize((64, 64), Image.LANCZOS)


def _paint_brows(char):
    h, w = 64, 64
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    strands = 0.5 + 0.5 * np.sin(xx * 0.9 + yy * 0.2)
    if char == 'noah':
        col = np.array([38, 24, 16], np.float32) * (0.82 + 0.26 * strands[..., None])
    else:
        col = np.array([24, 18, 18], np.float32) * (0.82 + 0.26 * strands[..., None])
    return col


def build_atlas(char, save_preview=None):
    base = Image.new('RGB', (W, H), (32, 34, 40))
    normal = Image.new('RGB', (W, H), (128, 128, 255))

    body = _paint_body(char)
    base.paste(body, (0, 0))
    qn = Image.open(os.path.join(QDIR, 'T_Superhero_Male_Normal.png')).convert('RGB').resize((768, 768), Image.LANCZOS)
    qa = np.asarray(qn, dtype=np.float32)
    qa = qa * 0.42 + np.array([128, 128, 255], np.float32) * 0.58
    normal.paste(Image.fromarray(np.clip(qa, 0, 255).astype(np.uint8)), (0, 0))

    for name, fn, strength in (
        ('hoodie', _paint_hoodie, 0.25),
        ('denim', _paint_denim, 0.25),
        ('leather', _paint_leather, 0.50),
        ('shoe', _paint_shoe, 0.40),
        ('sole', _paint_sole, 0.40),
        ('rib', _paint_rib, 0.60),
        ('metal', _paint_metal, 0.30),
        ('hair', _paint_hair, 0.50),
        ('tank', _paint_tank, 0.25),
        ('skin', _paint_skin, 0.15),
    ):
        rgb, height = fn(char)
        _put_region(base, normal, name, rgb, height, strength)

    # Eyes and dark eyebrow sub-rect.
    eyes = _paint_eyes(char)
    x0, y0, x1, y1 = REGIONS['eyes']
    base.paste(eyes, (x0, y0))
    normal.paste(Image.new('RGB', (x1 - x0, y1 - y0), (128, 128, 255)), (x0, y0))
    bx0, by0, bx1, by1 = BROW_RECT
    brows = _paint_brows(char)
    base.paste(Image.fromarray(np.clip(brows, 0, 255).astype(np.uint8)), (bx0, by0))
    normal.paste(Image.new('RGB', (bx1 - bx0, by1 - by0), (128, 128, 255)), (bx0, by0))
    # Shaved scalp stubble sub-rect for Riot's mohawk.
    sx0, sy0, sx1, sy1 = STUBBLE_RECT
    rng = np.random.default_rng(141)
    stub = np.zeros((sy1 - sy0, sx1 - sx0, 3), np.float32)
    stub[:] = (150, 112, 94)
    speck = rng.random((sy1 - sy0, sx1 - sx0))
    stub *= (0.80 + 0.28 * speck)[..., None]
    base.paste(Image.fromarray(np.clip(stub, 0, 255).astype(np.uint8)), (sx0, sy0))
    normal.paste(Image.new('RGB', (sx1 - sx0, sy1 - sy0), (128, 128, 255)), (sx0, sy0))
    # Dark gunmetal frame sub-rect inside the metal region.
    fx0, fy0, fx1, fy1 = FRAME_RECT
    frame = np.zeros((fy1 - fy0, fx1 - fx0, 3), np.float32)
    frame[:] = (34, 36, 42)
    frame *= (0.82 + 0.30 * _noise((fy1 - fy0, fx1 - fx0), 151, 2.0))[..., None]
    base.paste(Image.fromarray(np.clip(frame, 0, 255).astype(np.uint8)), (fx0, fy0))
    normal.paste(Image.new('RGB', (fx1 - fx0, fy1 - fy0), (128, 128, 255)), (fx0, fy0))

    # Texture gutters: stop bilinear filtering at region edges from sampling
    # the body skin across the atlas seam (visible at the front of the pants).
    arr = np.array(base)
    for name in ('hoodie', 'denim', 'leather'):
        x0, y0, x1, y1 = REGIONS[name]
        arr[y0:y1, 0:4] = arr[y0:y1, x1 - 4:x1]
        arr[y0:y1, x0 - 4:x0] = arr[y0:y1, x0:x0 + 4]
    base = Image.fromarray(arr)

    if save_preview:
        base.save(save_preview)
        normal.save(save_preview.replace('.png', '-normal.png'))

    b = io.BytesIO(); base.save(b, 'PNG', optimize=True); base_bytes = b.getvalue()
    b = io.BytesIO(); normal.save(b, 'PNG', optimize=True); normal_bytes = b.getvalue()
    return base_bytes, normal_bytes
