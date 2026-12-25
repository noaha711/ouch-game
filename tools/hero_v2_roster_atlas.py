"""Painted 1024 px atlas and normal map for the Phase 3 roster flyers.

Uses the same region layout and UV helpers as the Phase 2 atlas so the Phase 2
parts helpers keep working.  Every region is painted from the flyer's colour
and pattern definition in hero_v2_roster_defs.py.
"""
import io
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from hero_v2_base import QDIR
from hero_v2_atlas import (
    W, H, REGIONS, BODY, BROW_RECT, STUBBLE_RECT, FRAME_RECT,
    uv, uv_body, uv_brow, uv_stubble, uv_frame, uv_eye,
    _noise, _blur, _normal_from_height, _put_region,
)


def _fabric(defn, region, seed=300):
    colors = defn['colors']
    base = np.array(colors.get(region, (128, 128, 128)), np.float32)
    pat = defn.get('patterns', {}).get(region, '')
    h = w = 256
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    grain = _noise((h, w), seed, 2.0) * 0.45 + _noise((h, w), seed + 1, 7.0) * 0.55
    img = np.zeros((h, w, 3), np.float32)
    img[:] = base

    if pat == 'twill':
        img *= (0.93 + 0.10 * np.sin((xx + yy) * 0.9) * 0.5 + 0.08 * grain)[..., None]
    elif pat == 'suit':
        tw = 0.5 + 0.5 * np.sin((xx + yy * 1.3) * 1.1)
        img *= (0.92 + 0.10 * tw + 0.06 * grain)[..., None]
        # subtle pinstripes
        img *= (1.0 - 0.10 * (np.abs((xx % 32) - 16) < 1))[..., None]
    elif pat == 'nurse':
        folds = 0.5 + 0.5 * np.sin(xx * 0.05 + np.sin(yy * 0.02) * 1.2)
        img *= (0.94 + 0.07 * folds + 0.03 * grain)[..., None]
        # tiny stitched pocket line
        img[176:180, 58:198] *= 0.90
    elif pat == 'tights':
        img *= (0.92 + 0.08 * grain + 0.04 * np.sin(xx * 0.8))[..., None]
    elif pat == 'floral':
        img *= (0.92 + 0.12 * grain)[..., None]
        rng = np.random.default_rng(31)
        for _ in range(26):
            cx, cy = rng.uniform(0, w), rng.uniform(0, h)
            r = rng.uniform(5, 10)
            col = np.array([(250, 220, 160), (255, 150, 190), (255, 236, 220)][rng.integers(0, 3)], np.float32)
            for k in range(5):
                a = k * 1.256 + rng.uniform(0, 1)
                px, py = cx + np.cos(a) * r * 0.6, cy + np.sin(a) * r * 0.6
                m = ((xx - px) ** 2 + (yy - py) ** 2) < (r * 0.48) ** 2
                img[m] = img[m] * 0.2 + col * 0.8
            md = ((xx - cx) ** 2 + (yy - cy) ** 2) < (r * 0.26) ** 2
            img[md] = np.array([248, 196, 70], np.float32)
        # palm-leaf strokes
        for _ in range(10):
            cx, cy = rng.uniform(0, w), rng.uniform(0, h)
            m = (np.abs(xx - cx) < 14) & (np.abs(yy - cy - (xx - cx) * 0.5) < 2)
            img[m] *= 0.72
    elif pat == 'boardshorts':
        img *= (0.94 + 0.08 * grain)[..., None]
        # darker side panels
        img[:, :26] *= 0.82
        img[:, 230:] *= 0.82
        img[:, 26:32] += 26
        img[:, 224:230] += 26
    elif pat == 'bandage':
        img[:] = (238, 234, 222)
        ridges = 0.5 + 0.5 * np.sin(yy * 0.55 + np.sin(xx * 0.04) * 1.3)
        img *= (0.90 + 0.13 * ridges + 0.05 * grain)[..., None]
        # overlap seams
        for sy in (26, 92, 158, 224):
            img[sy:sy + 3, :] *= 0.84
        # faint ink signatures and doodles
        rng = np.random.default_rng(47)
        arr = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
        d = ImageDraw.Draw(arr, 'RGBA')
        for _ in range(14):
            x0, y0 = rng.uniform(8, 220), rng.uniform(8, 240)
            pts = [(x0 + i * 6, y0 + rng.uniform(-5, 5)) for i in range(rng.integers(3, 7))]
            d.line(pts, fill=(54, 62, 86, 120), width=2)
        img = np.asarray(arr, dtype=np.float32)
    elif pat == 'woven':
        img *= (0.90 + 0.10 * np.sin(xx * 0.7) * np.sin(yy * 0.7) * 0.5 + 0.10 * grain)[..., None]
    elif pat == 'leaf':
        img *= (0.82 + 0.26 * (yy / h) + 0.10 * grain)[..., None]
        veins = np.abs(np.sin(xx * 0.35)) < 0.05
        img[veins] *= 0.78
    elif pat == 'plaid':
        bands_x = ((xx % 64) < 24) | ((xx % 64) > 48)
        bands_y = ((yy % 64) < 24) | ((yy % 64) > 48)
        img[bands_x] *= 0.74
        img[bands_y] *= 0.78
        thin_x = np.abs((xx % 64) - 36) < 2
        thin_y = np.abs((yy % 64) - 36) < 2
        acc = np.array(colors.get('rib', (160, 140, 90)), np.float32)
        img[thin_x] = img[thin_x] * 0.45 + acc * 0.55
        img[thin_y] = img[thin_y] * 0.45 + acc * 0.55
        img *= (0.93 + 0.10 * grain)[..., None]
    elif pat in ('cargo', 'shorts'):
        img *= (0.92 + 0.12 * grain)[..., None]
        # cargo pocket seams
        for sx, sy in ((40, 60), (170, 60), (40, 170), (170, 170)):
            img[sy:sy + 52, sx:sx + 46] *= 0.94
            edge = np.zeros((h, w), bool)
            edge[sy:sy + 2, sx:sx + 46] = True
            edge[sy + 50:sy + 52, sx:sx + 46] = True
            edge[sy:sy + 52, sx:sx + 2] = True
            edge[sy:sy + 52, sx + 44:sx + 46] = True
            img[edge] *= 0.78
    elif pat == 'knit':
        img *= (0.86 + 0.16 * (0.5 + 0.5 * np.sin(xx * 0.75)) + 0.06 * grain)[..., None]
    elif pat == 'tunic':
        img *= (0.92 + 0.10 * np.sin(yy * 0.18 + xx * 0.02) * 0.5 + 0.10 * grain)[..., None]
        img[0:10, :] *= 0.80
    elif pat == 'linen':
        slub = _noise((h, w), seed + 4, 12.0)
        img *= (0.90 + 0.12 * grain + 0.08 * slub)[..., None]
    elif pat == 'jersey':
        holes = 0.5 + 0.5 * np.sin(xx * 1.3) * np.sin(yy * 1.3)
        img *= (0.86 + 0.14 * holes + 0.10 * grain)[..., None]
    elif pat == 'leather':
        img *= (0.84 + 0.18 * grain + 0.08 * _noise((h, w), seed + 5, 1.4))[..., None]
        creases = _blur(_noise((h, w), seed + 6, 10.0), 1.2)
        img *= (0.90 + 0.16 * creases)[..., None]
        img[0:6, :] *= 0.86
    elif pat == 'fleece':
        fl = _noise((h, w), seed + 7, 2.0)
        img *= (0.86 + 0.22 * fl)[..., None]
    elif pat == 'wool':
        img *= (0.90 + 0.10 * np.sin((xx - yy) * 0.6) * 0.5 + 0.10 * grain)[..., None]
    elif pat == 'coat':
        # structured dark wool: diagonal weave, soft cool sheen and pressed seams
        tw = 0.5 + 0.5 * np.sin((xx * 0.85 + yy * 0.65))
        sheen = _blur(_noise((h, w), seed + 12, 14.0), 1.0)
        img *= (0.88 + 0.12 * tw + 0.12 * sheen + 0.06 * grain)[..., None]
        img[:, 68:71] *= 0.78
        img[:, 184:187] *= 0.80
        img[128:131, :] *= 0.86
    elif pat == 'pirate_coat':
        img *= (0.90 + 0.10 * np.sin((xx + yy * 0.4) * 0.5) * 0.5 + 0.10 * grain)[..., None]
        img[:, 126:130] *= 0.78
    elif pat == 'racing':
        img *= (0.94 + 0.07 * grain)[..., None]
        # two white racing stripes
        img[:, 86:108] = np.array([248, 246, 240], np.float32)
        img[:, 148:170] = np.array([248, 246, 240], np.float32)
        img[:, 86:88] *= 0.82
        img[:, 168:170] *= 0.82
        # sponsor patches
        arr = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
        d = ImageDraw.Draw(arr)
        for cx, cy, cw, ch, col in ((42, 58, 30, 18, (25, 28, 34)),
                                    (206, 74, 32, 18, (25, 28, 34)),
                                    (206, 196, 30, 22, (248, 246, 240))):
            d.rectangle((cx - cw // 2, cy - ch // 2, cx + cw // 2, cy + ch // 2), fill=col)
            d.rectangle((cx - cw // 2 + 4, cy - ch // 2 + 5, cx + cw // 2 - 4, cy - ch // 2 + 8), fill=(230, 230, 230) if col != (248, 246, 240) else (200, 50, 40))
        img = np.asarray(arr, dtype=np.float32)
    elif pat == 'bone':
        img[:] = (232, 226, 210)
        pores = _noise((h, w), seed + 8, 2.0)
        img *= (0.86 + 0.20 * pores)[..., None]
        img *= (0.94 + 0.10 * np.clip(yy / h, 0, 1))[..., None]
        # warm staining and hairline cracks
        stain = _blur(_noise((h, w), seed + 9, 14.0), 3.0)
        img[..., 0] += 8 * stain
        img[..., 2] -= 14 * stain
        rng = np.random.default_rng(71)
        arr = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
        d = ImageDraw.Draw(arr, 'RGBA')
        for _ in range(8):
            x0, y0 = rng.uniform(10, 240), rng.uniform(10, 240)
            pts = [(x0, y0)]
            for _ in range(4):
                pts.append((pts[-1][0] + rng.uniform(-18, 18), pts[-1][1] + rng.uniform(6, 20)))
            d.line(pts, fill=(92, 80, 62, 150), width=1)
        img = np.asarray(arr, dtype=np.float32)
    elif pat == 'robot':
        # brushed metal streaks and panel seams
        br = _blur(_noise((h, w), seed + 10, 18.0), 0.6)
        streak = _noise((h, w), seed + 11, 2.0)
        img *= (0.86 + 0.16 * br + 0.08 * streak + 0.08 * np.sin(yy * 0.9))[..., None]
        for sy in (0, 84, 170):
            img[sy:sy + 3, :] *= 0.62
            img[sy + 3:sy + 5, :] += 12
        for sx in (0, 126):
            img[:, sx:sx + 3] *= 0.68
        # rivets at panel corners
        for rx, ry in ((14, 14), (240, 14), (14, 78), (240, 78), (14, 100), (240, 100), (14, 184), (240, 184)):
            m = ((xx - rx) ** 2 + (yy - ry) ** 2) < 9
            img[m] = np.array([190, 200, 210], np.float32)
    else:
        img *= (0.92 + 0.12 * grain)[..., None]

    height = grain * 0.30 + 0.25
    if pat == 'bandage':
        height = (0.5 + 0.5 * np.sin(yy * 0.55)) * 0.55 + grain * 0.15 + 0.2
    elif pat == 'robot':
        height = 0.25 + 0.3 * np.sin(yy * 0.9) * 0.2 + grain * 0.2
    elif pat == 'plaid':
        height = grain * 0.25 + 0.3
    return img, height


def _paint_body(defn):
    """Recolour the Quaternius skin map to the flyer's skin tone while
    flattening out the baked dark hair and underwear of the source texture, so
    nothing dark ever shows on exposed scalp, chest, arms or legs."""
    src = Image.open(os.path.join(QDIR, 'T_Superhero_Male_Dark.png')).convert('RGB').resize((768, 768), Image.LANCZOS)
    a = np.asarray(src, dtype=np.float32) / 255.0
    lum = 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]
    mean = float(lum.mean())
    rel = lum / max(mean, 0.05)
    # Very soft shading only: baked hair/clothes fall to a ~0.68 floor, which
    # reads as gentle skin shadow instead of a dark patch.
    ratio = np.clip(0.86 + (rel - 1.0) * 0.12, 0.74, 1.12)
    target = np.array(defn['skin'], np.float32) / 255.0
    out = np.clip(target[None, None, :] * ratio[..., None], 0, 1)
    img = Image.fromarray((out * 255).astype(np.uint8))
    img = img.filter(ImageFilter.GaussianBlur(2.4))
    img = _paint_face(img, defn)
    return img


def _paint_face(img, defn):
    f = defn['face']
    d = ImageDraw.Draw(img, 'RGBA')
    S = 768.0

    def P(u, v):
        return (u * S, v * S)

    skin = img.getpixel((int(0.102 * S), int(0.258 * S)))
    if isinstance(skin, tuple) and len(skin) == 3:
        skin = tuple(int(c) for c in skin)
    else:
        skin = tuple(defn['skin'])

    # soft cheek warmth
    blush = f.get('blush', 0.25)
    if blush > 0:
        col = f.get('blush_col', (200, 110, 96))
        for cu, cv in ((0.124, 0.262), (0.248, 0.262)):
            cx, cy = P(cu, cv)
            d.ellipse((cx - 26, cy - 18, cx + 26, cy + 18), fill=tuple(col) + (int(40 * blush),))

    # lighten the eye sockets
    for eu, ev in ((0.146, 0.202), (0.227, 0.202)):
        ex, ey = P(eu, ev)
        d.ellipse((ex - 26, ey - 13, ex + 26, ey + 13), fill=skin + (95,))
        d.ellipse((ex - 20, ey - 9, ex + 20, ey + 9), fill=tuple(min(255, c + 6) for c in skin) + (90,))

    # eyeliner / smoky shadow
    eyeliner = f.get('eyeliner', 0.0)
    if eyeliner > 0:
        for eu, ev in ((0.146, 0.202), (0.227, 0.202)):
            ex, ey = P(eu, ev)
            d.arc((ex - 24, ey - 15, ex + 24, ey + 15), 195, 345, fill=(24, 18, 22, int(170 * eyeliner)), width=3)
            d.arc((ex - 22, ey - 10, ex + 22, ey + 16), 20, 160, fill=(30, 22, 26, int(90 * eyeliner)), width=2)
            # lash tips
            for lx in (-18, -8, 2, 12, 20):
                d.line((ex + lx, ey - 11, ex + lx * 1.18, ey - 17), fill=(18, 14, 18, int(160 * eyeliner)), width=2)

    # age lines
    age = f.get('age_lines', 0.0)
    if age > 0:
        for vy in (0.148, 0.160, 0.172):
            d.arc((P(0.135, vy)[0], P(0.135, vy)[1], P(0.237, vy)[0], P(0.237, vy)[1] + 10),
                  200, 340, fill=(120, 80, 62, int(60 * age)), width=2)
        for side in (-1, 1):
            ex, ey = P(0.146 if side < 0 else 0.227, 0.205)
            for k in (-1, 0, 1):
                d.line((ex + side * 20, ey + k * 3, ex + side * 32, ey + k * 7), fill=(120, 80, 62, int(70 * age)), width=1)

    # stubble / beard paint
    stub = max(f.get('stubble', 0.0), f.get('beard', 0.0))
    if stub > 0:
        rng = np.random.default_rng(19)
        for _ in range(int(1200 * stub)):
            u = rng.uniform(0.080, 0.292)
            v = rng.uniform(0.250, 0.345)
            du = (u - 0.186) / 0.108
            dv = (v - 0.300) / 0.055
            if du * du + dv * dv > 1.0:
                continue
            if abs(u - 0.186) < 0.042 and abs(v - 0.264) < 0.022:
                continue
            x, y = P(u, v)
            r = rng.uniform(0.35, 0.8)
            d.ellipse((x - r, y - r, x + r, y + r), fill=(42, 32, 28, rng.integers(20, 52)))

    # scar
    scar = f.get('scar')
    if scar:
        if scar == 'brow':
            pts = [P(0.231, 0.168), P(0.236, 0.190), P(0.241, 0.214), P(0.244, 0.236)]
        else:
            pts = [P(0.246, 0.232), P(0.252, 0.250), P(0.256, 0.268)]
        d.line(pts, fill=(112, 64, 54, 80), width=2)
        d.line(pts, fill=(224, 178, 160, 95), width=1)

    # mouth
    mx, my = P(0.186, 0.264)
    d.ellipse((mx - 46, my - 18, mx + 46, my + 18), fill=skin + (255,))
    d.ellipse((mx - 38, my - 14, mx + 38, my + 14), fill=tuple(min(255, c + 6) for c in skin) + (255,))

    lip_up = tuple(defn['lip_up'])
    lip_lo = tuple(defn['lip_lo'])
    lipstick = f.get('lipstick', 0.0)
    if lipstick:
        lip_up = tuple(int(c * (1 - 0.35 * lipstick)) for c in lip_up)
        lip_lo = tuple(int(c * (1 - 0.30 * lipstick)) for c in lip_lo)
    else:
        # bare lips: keep them close to the surrounding skin tone
        lip_up = tuple(int(skin[i] * 0.42 + lip_up[i] * 0.58) for i in range(3))
        lip_lo = tuple(int(skin[i] * 0.34 + lip_lo[i] * 0.66) for i in range(3))
    lip_thin = 0.72 if lipstick < 0.25 else 1.0
    width = f.get('mouth_w', 24.0)
    open_h = f.get('mouth_open', 0.0)
    smile = f.get('smile', 0.0)
    kind = f.get('mouth', 'closed')
    if f.get('beard', 0.0) >= 0.7:
        kind = 'none'
    if kind != 'none':
        SS = 4
        x0, y0 = int(mx - 50), int(my - 28)
        mw, mh = 100, 56
        mo = Image.new('RGBA', (mw * SS, mh * SS), (0, 0, 0, 0))
        md = ImageDraw.Draw(mo)

        def M(x, y):
            return ((x - x0) * SS, (y - y0) * SS)

        # upper lip
        for sgn in (-1, 1):
            cxp = mx + sgn * width * 0.48
            px, py = M(cxp, my - 5.5)
            rx, ry = width * 0.48 * SS, 4.0 * SS * lip_thin
            md.ellipse((px - rx, py - ry, px + rx, py + ry), fill=lip_up + (228,))
        px, py = M(mx, my - 5.0)
        md.ellipse((px - width * 0.42 * SS, py - 4.0 * SS, px + width * 0.42 * SS, py + 4.0 * SS), fill=lip_up + (228,))
        # lower lip
        px, py = M(mx, my + 4.5)
        md.ellipse((px - width * 0.80 * SS, py - 5.8 * SS * lip_thin, px + width * 0.80 * SS, py + 5.8 * SS * lip_thin), fill=lip_lo + (232,))
        px, py = M(mx, my + 2.6)
        px, py = M(mx - 2, my + 4.5)
        md.ellipse((px - width * 0.30 * SS, py - 2.0 * SS, px + width * 0.30 * SS, py + 2.0 * SS), fill=(236, 190, 176, 80))
        if kind in ('grin', 'open_small') and open_h > 0:
            px, py = M(mx, my + 0.5)
            md.ellipse((px - width * 0.70 * SS, py - open_h * SS, px + width * 0.70 * SS, py + open_h * SS),
                       fill=(44, 20, 22, 255))
            teeth = 5 if kind == 'grin' else 4
            tw = width * 1.15 / teeth
            for i in range(teeth):
                tx0 = mx - width * 0.58 + i * tw
                p0 = M(tx0, my - open_h * 0.8 + abs(i - teeth // 2) * 0.3)
                p1 = M(tx0 + tw * 0.86, my - 1.0)
                md.rectangle((p0[0], p0[1], p1[0], p1[1]), fill=(228, 220, 204, 255))
            # lower teeth hint
            if kind == 'grin':
                for i in range(4):
                    tx0 = mx - width * 0.42 + i * (width * 0.84 / 4)
                    p0 = M(tx0, my + open_h * 0.32)
                    p1 = M(tx0 + width * 0.14, my + open_h * 0.72)
                    md.rectangle((p0[0], p0[1], p1[0], p1[1]), fill=(214, 204, 186, 255))
        # mouth line, corners lift or drop with smile
        c1 = my - 2.0 - smile * 900.0
        pts = [M(mx - width, c1), M(mx - width * 0.5, my + 1.0), M(mx, my + 2.0 + (0.0 if open_h else 0.0)),
               M(mx + width * 0.5, my + 1.0), M(mx + width, c1)]
        md.line(pts, fill=(78, 38, 34, 228), width=int(round(2.0 * SS)))
        for sgn in (-1, 1):
            px, py = M(mx + sgn * width, c1 - 1.0)
            md.ellipse((px - 1.6 * SS, py - 1.6 * SS, px + 1.6 * SS, py + 1.6 * SS), fill=(78, 38, 34, 190))
        # chin shadow
        px, py = M(mx, my + 16)
        md.ellipse((px - 12 * SS, py - 3 * SS, px + 12 * SS, py + 3 * SS), fill=(118, 74, 56, 24))
        mo = mo.resize((mw, mh), Image.LANCZOS)
        img.paste(mo, (x0, y0), mo)

    # freckles
    freckles = f.get('freckles', 0)
    if freckles:
        rng = np.random.default_rng(7)
        for _ in range(int(freckles)):
            u = rng.uniform(0.115, 0.257)
            v = rng.uniform(0.212, 0.256)
            x, y = P(u, v)
            r = rng.uniform(0.6, 1.2)
            d.ellipse((x - r, y - r, x + r, y + r), fill=(122, 78, 54, rng.integers(34, 64)))
    # soft smile creases for happy faces
    if smile > 0.004:
        d.arc((mx - 34, my - 16, mx - 16, my + 10), 300, 60, fill=(126, 78, 60, 26), width=2)
        d.arc((mx + 16, my - 16, mx + 34, my + 10), 120, 240, fill=(126, 78, 60, 26), width=2)
    # Phase 05 painted plane pass: cheekbones, sockets, nose bridge, folds,
    # lower lip and chin.  Drawn on a blurred overlay limited to the face, so
    # no shadow can bleed across an atlas seam onto the scalp or neck.
    ov = Image.new('RGBA', img.size, (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    sh = tuple(int(c * 0.66) for c in skin)
    lt = tuple(min(255, int(c * 1.13 + 9)) for c in skin)
    for cu, cv in ((0.120, 0.234), (0.252, 0.234)):
        cx, cy = P(cu, cv)
        od.ellipse((cx - 24, cy - 11, cx + 24, cy + 11), fill=lt + (42,))
    for s in (-1, 1):
        # cheekbone-to-jaw plane break
        pts = [P(0.186 + s * 0.072, 0.246), P(0.186 + s * 0.060, 0.268),
               P(0.186 + s * 0.046, 0.288), P(0.186 + s * 0.034, 0.302)]
        od.line(pts, fill=sh + (38,), width=6)
        # bridge of nose side plane
        od.line([P(0.186 + s * 0.015, 0.186), P(0.186 + s * 0.019, 0.212),
                 P(0.186 + s * 0.020, 0.226)], fill=sh + (40,), width=5)
        # nasolabial fold to mouth corner
        od.line([P(0.186 + s * 0.040, 0.242), P(0.186 + s * 0.048, 0.258),
                 P(0.186 + s * 0.046, 0.276)], fill=sh + (30,), width=4)
    # nose bridge and tip highlight
    od.line([P(0.186, 0.182), P(0.185, 0.216)], fill=lt + (52,), width=5)
    ex, ey = P(0.186, 0.232)
    od.ellipse((ex - 8, ey - 6, ex + 8, ey + 6), fill=lt + (38,))
    # eyelid crease and under-eye socket plane
    for eu, ev in ((0.146, 0.202), (0.227, 0.202)):
        ex, ey = P(eu, ev)
        od.arc((ex - 28, ey - 23, ex + 28, ey - 6), 200, 340, fill=sh + (56,), width=5)
        od.arc((ex - 24, ey + 7, ex + 24, ey + 19), 25, 155, fill=sh + (28,), width=4)
    # under-lip crease and chin highlight
    od.ellipse((mx - 17, my + 21, mx + 17, my + 29), fill=sh + (30,))
    od.ellipse((mx - 13, my + 34, mx + 13, my + 43), fill=lt + (30,))
    ov = ov.filter(ImageFilter.GaussianBlur(2.4))
    img = Image.alpha_composite(img.convert('RGBA'), ov).convert('RGB')
    return img


def _paint_eyes(defn):
    """Centred, wider iris with a limbal ring and upper-lid contact shadow."""
    S = 256
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    cx = cy = (S - 1) / 2.0
    dx = (xx - cx) / S
    dy = (yy - cy) / S
    r = np.sqrt(dx * dx + dy * dy)
    sclera = np.array(defn.get('sclera', (245, 240, 232)), np.float32)
    inner, outer, ring_col = [np.array(c, np.float32) for c in defn['iris']]
    img = np.zeros((S, S, 3), np.float32)
    img[:] = sclera
    # soft globe shading and warm corners
    img *= (1.0 - 0.20 * np.clip((r - 0.26) / 0.28, 0, 1))[..., None]
    pink = np.clip((r - 0.34) / 0.14, 0, 1) * 0.22
    img = img * (1 - pink[..., None]) + np.array([212, 150, 140], np.float32) * pink[..., None]
    # upper eyelid contact shadow across the sclera and iris top
    lid = np.clip((-0.150 - dy) / 0.150, 0, 1)
    img *= (1.0 - 0.50 * lid)[..., None]
    lower = np.clip((dy - 0.275) / 0.090, 0, 1)
    img = img * (1 - 0.22 * lower[..., None]) + np.array([190, 128, 118], np.float32) * (0.22 * lower[..., None])
    ir = 0.272
    pupil = 0.104
    t = np.clip((r - pupil) / (ir - pupil), 0, 1)
    iris_col = inner + (outer - inner) * (t ** 0.80)[..., None]
    ang = np.arctan2(dy, dx)
    fibers = 0.5 + 0.5 * np.sin(ang * 34.0 + r * 52.0)
    iris_col *= (0.86 + 0.18 * fibers * t)[..., None]
    iris_col *= (1.0 - 0.30 * np.clip((r - 0.19) / 0.07, 0, 1))[..., None]
    m = np.clip((ir - r) / 0.008, 0, 1)
    img = img * (1 - m[..., None]) + iris_col * m[..., None]
    # dark limbal ring separates the iris from the sclera
    limbal = np.exp(-((r - ir) / 0.010) ** 2)
    limbal_col = ring_col * 0.42
    img = img * (1 - 0.85 * limbal[..., None]) + limbal_col * (0.85 * limbal[..., None])
    pupil_shadow = np.clip((pupil - r) / 0.010, 0, 1)
    img = img * (1 - pupil_shadow[..., None] * 0.96)
    # two catchlights offset to the key light; the lid shadow passes over them
    for (hx0, hy0, hr0, amt) in ((-0.074, -0.082, 0.048, 255.0), (0.060, 0.058, 0.022, 238.0)):
        hx = xx - (cx + S * hx0)
        hy = yy - (cy + S * hy0)
        hr = np.sqrt(hx * hx + hy * hy)
        hm = np.clip((S * hr0 - hr) / (S * 0.010), 0, 1)
        img = img * (1 - hm[..., None]) + amt * hm[..., None]
    img *= (1.0 - 0.28 * lid)[..., None]
    return Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).resize((64, 64), Image.LANCZOS)


def _paint_hair(defn):
    """Painted hair with long combed strands running root-to-tip."""
    h = w = 256
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    broad = _blur(_noise((h, w), 110, 7.0), 2.0)
    flow = np.sin(xx * 0.105 + np.sin(yy * 0.022) * 1.4)
    strands = 0.5 + 0.5 * flow
    strand2 = 0.5 + 0.5 * np.sin(xx * 0.24 + yy * 0.028 + 1.3)
    wobble = _noise((h, w), 111, 5.0)
    fine = _noise((h, w), 112, 1.2)
    dark = np.array(defn['hair'][0], np.float32)
    light = np.array(defn['hair'][1], np.float32)
    t = np.clip(0.16 + 0.30 * strands + 0.20 * strand2 + 0.22 * broad + 0.12 * wobble + 0.10 * fine, 0, 1)
    base = dark + (light - dark) * t[..., None]
    # roots darker at the hairline (v=0), tips slightly lighter
    base *= (0.78 + 0.26 * np.clip(yy / 180.0, 0, 1))[..., None]
    # occasional darker parted strand for silhouette read
    part = np.exp(-((xx - 118.0) / 7.0) ** 2)
    base *= (1.0 - 0.16 * part)[..., None]
    height = 0.18 + 0.32 * strands + 0.20 * strand2 + 0.16 * wobble + 0.10 * broad
    return base, height


def _paint_brows(defn):
    """Tapered eyebrow: dense root, lighter tail and individual warm strands."""
    h = w = 64
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    strand = 0.5 + 0.5 * np.sin(xx * 1.15 + yy * 0.55 + 0.4 * np.sin(yy * 0.33))
    fine = 0.5 + 0.5 * np.sin(xx * 2.35 - yy * 0.2)
    taper = 0.72 + 0.28 * np.sin(np.clip(xx / 63.0, 0, 1) * np.pi)
    base = np.array(defn['brow'], np.float32)
    warm = np.minimum(255.0, base + np.array([16.0, 9.0, 4.0], np.float32))
    col = (base[None, None, :] * (0.88 + 0.18 * strand[..., None])
           + (warm - base)[None, None, :] * (0.30 * strand[..., None] * taper[..., None]))
    col *= (0.80 + 0.20 * fine[..., None]) * taper[..., None]
    return np.clip(col, 0, 255)


def _sensor_lens(glow=False):
    """Recessed cyan sensor lens for Chrome Reaper (base or emissive mask)."""
    S = 128
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    cx = cy = (S - 1) / 2.0
    dx = (xx - cx) / (S * 0.5)
    dy = (yy - cy) / (S * 0.5)
    r = np.sqrt(dx * dx + dy * dy)
    if glow:
        core = np.clip(1.25 - r * 1.35, 0, 1) ** 1.6
        ring = np.exp(-((r - 0.62) / 0.16) ** 2) * 0.55
        v = np.clip(core * 1.2 + ring, 0, 1)
        img = np.zeros((S, S, 3), np.float32)
        img[..., 0] = v * 130
        img[..., 1] = v * 240
        img[..., 2] = v * 255
        return Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).resize((64, 64), Image.LANCZOS)
    img = np.zeros((S, S, 3), np.float32)
    img[:] = (10, 22, 30)
    ring = np.exp(-((r - 0.66) / 0.14) ** 2)
    img += ring[..., None] * np.array([12, 44, 58], np.float32)
    inner = np.clip(0.55 - r * 0.6, 0, 1)
    img += inner[..., None] * np.array([8, 36, 48], np.float32)
    return Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).resize((64, 64), Image.LANCZOS)


def build_roster_glow(char):
    """Emissive mask PNG for a roster flyer (currently Chrome Reaper's lenses)."""
    if char != 'chrome-reaper':
        return None
    mask = Image.new('RGB', (W, H), (0, 0, 0))
    x0, y0, x1, y1 = REGIONS['eyes']
    mask.paste(_sensor_lens(True), (x0, y0))
    b = io.BytesIO()
    mask.save(b, 'PNG', optimize=True)
    return b.getvalue()


def build_roster_atlas(char, save_preview=None):
    defn = ROSTER[char]
    base = Image.new('RGB', (W, H), (32, 34, 40))
    normal = Image.new('RGB', (W, H), (128, 128, 255))

    body = _paint_body(defn)
    base.paste(body, (0, 0))
    qn = Image.open(os.path.join(QDIR, 'T_Superhero_Male_Normal.png')).convert('RGB').resize((768, 768), Image.LANCZOS)
    qa = np.asarray(qn, dtype=np.float32)
    qa = qa * 0.42 + np.array([128, 128, 255], np.float32) * 0.58
    normal.paste(Image.fromarray(np.clip(qa, 0, 255).astype(np.uint8)), (0, 0))

    for i, (name, strength) in enumerate((
        ('hoodie', 0.30), ('denim', 0.28), ('leather', 0.45), ('shoe', 0.40),
        ('sole', 0.40), ('rib', 0.55), ('metal', 0.30), ('tank', 0.28), ('skin', 0.15),
    )):
        rgb, height = _fabric(defn, name, seed=300 + i * 13)
        _put_region(base, normal, name, rgb, height, strength)
    rgb, height = _paint_hair(defn)
    _put_region(base, normal, 'hair', rgb, height, 0.5)

    # Eyes, brows and dark frame sub-rect.
    eyes = _sensor_lens(False) if char == 'chrome-reaper' else _paint_eyes(defn)
    x0, y0, x1, y1 = REGIONS['eyes']
    base.paste(eyes, (x0, y0))
    normal.paste(Image.new('RGB', (x1 - x0, y1 - y0), (128, 128, 255)), (x0, y0))
    bx0, by0, bx1, by1 = BROW_RECT
    brows = _paint_brows(defn)
    base.paste(Image.fromarray(np.clip(brows, 0, 255).astype(np.uint8)), (bx0, by0))
    normal.paste(Image.new('RGB', (bx1 - bx0, by1 - by0), (128, 128, 255)), (bx0, by0))
    fx0, fy0, fx1, fy1 = FRAME_RECT
    frame = np.zeros((fy1 - fy0, fx1 - fx0, 3), np.float32)
    frame[:] = defn['colors'].get('frame', (34, 36, 42))
    frame *= (0.84 + 0.28 * _noise((fy1 - fy0, fx1 - fx0), 151, 2.0))[..., None]
    base.paste(Image.fromarray(np.clip(frame, 0, 255).astype(np.uint8)), (fx0, fy0))
    normal.paste(Image.new('RGB', (fx1 - fx0, fy1 - fy0), (128, 128, 255)), (fx0, fy0))

    # Stubble sub-rect for shaved scalps.
    sx0, sy0, sx1, sy1 = STUBBLE_RECT
    rng = np.random.default_rng(141)
    stub = np.zeros((sy1 - sy0, sx1 - sx0, 3), np.float32)
    hc = np.array(defn['hair'][0], np.float32)
    stub[:] = hc * 0.75 + np.array([70, 60, 54], np.float32) * 0.25
    spec = rng.random((sy1 - sy0, sx1 - sx0))
    stub *= (0.78 + 0.34 * spec)[..., None]
    base.paste(Image.fromarray(np.clip(stub, 0, 255).astype(np.uint8)), (sx0, sy0))
    normal.paste(Image.new('RGB', (sx1 - sx0, sy1 - sy0), (128, 128, 255)), (sx0, sy0))

    # Texture gutters on right-edge regions to stop seam bleed.
    arr = np.array(base)
    for name in ('hoodie', 'denim', 'leather', 'shoe', 'sole', 'rib', 'metal', 'hair', 'tank', 'skin'):
        rx0, ry0, rx1, ry1 = REGIONS[name]
        # Pad only into the free atlas gutter on the left; the body/hair
        # regions start at column 0, so a global wrap copy would overwrite them.
        if rx0 >= 4:
            arr[ry0:ry1, rx0 - 4:rx0] = arr[ry0:ry1, rx0:rx0 + 4]
    base = Image.fromarray(arr)

    if char == 'viper-vale':
        from hero_phase_p2_viper import paint_viper_atlas
        base, normal = paint_viper_atlas(base, normal, defn)

    if char in ('jungle-jinx', 'midnight-mercy', 'crash-nurse'):
        from hero_phase_p3_extra import PHASE3_PAINTERS
        base, normal = PHASE3_PAINTERS[char](base, normal, defn)

    if char == 'marisol-vega':
        from hero_phase_p4_marisol import paint_marisol_atlas
        base, normal = paint_marisol_atlas(base, normal, defn)

    if char == 'vesper-hex':
        from hero_phase_p5_vesper import paint_vesper_atlas
        base, normal = paint_vesper_atlas(base, normal, defn)

    if char == 'simone-sparks':
        from hero_phase_p6_simone import paint_simone_atlas
        base, normal = paint_simone_atlas(base, normal, defn)

    if save_preview:
        base.save(save_preview)
        normal.save(save_preview.replace('.png', '-normal.png'))
    b = io.BytesIO(); base.save(b, 'PNG', optimize=True); base_bytes = b.getvalue()
    b = io.BytesIO(); normal.save(b, 'PNG', optimize=True); normal_bytes = b.getvalue()
    return base_bytes, normal_bytes


# Imported late to avoid a circular import at module load.
from hero_v2_roster_defs import ROSTER
