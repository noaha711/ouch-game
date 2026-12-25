#!/usr/bin/env python3
"""Phase 9 evidence composer: contact/face sheets, before/after clips, backdrop metrics."""
import json, os, re, glob, math
from PIL import Image, ImageDraw, ImageFont, ImageStat

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'files/phase9-release-check')
RAW = os.path.join(OUT, 'raw')
BUILD = 'phase8-2026-12h'
ORDER = ['noah','riot-rex','captain-catastrophe','bonehead','nine-to-five','vacation-disaster','castaway','crash-nurse','dusty-drifter','jack-crash','viper-vale','jungle-jinx','emerald-ace','midnight-mercy','throttle','chrome-reaper']
NAMES = {c['id']: c['name'] for c in json.load(open(os.path.join(ROOT, 'docs/hero-roster/../..', 'package.json'))) .get('__none__', [])} if False else {}
# names from roster.js (simple regex)
roster_src = open(os.path.join(ROOT, 'src/roster.js')).read()
for m in re.finditer(r"id:\s*'([^']+)'[\s\S]{0,220}?name:\s*'([^']+)'", roster_src):
    NAMES.setdefault(m.group(1), m.group(2))

def font(size, bold=True):
    for p in ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf' if bold else '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf']:
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()

def label_font(size):
    try:
        return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf', size)
    except Exception:
        return font(size, False)

def fit_image(path, w, h, bg=(10, 9, 14)):
    im = Image.open(path).convert('RGB')
    im.thumbnail((w, h), Image.LANCZOS)
    canvas = Image.new('RGB', (w, h), bg)
    canvas.paste(im, ((w - im.width)//2, (h - im.height)//2))
    return canvas

def make_sheet(kind, files, cols, tile_w, tile_h, title, subtitle, outname):
    rows = math.ceil(len(files)/cols)
    pad = 14; head = 84; cap = 46
    W = cols*(tile_w+pad)+pad
    H = head + rows*(tile_h+cap+pad)+pad
    sheet = Image.new('RGB', (W, H), (8, 7, 12))
    d = ImageDraw.Draw(sheet)
    d.text((pad, 14), title, fill=(255, 214, 92), font=font(30))
    d.text((pad, 52), subtitle, fill=(180, 176, 190), font=font(15, False))
    for i, cid in enumerate(files):
        r, c = divmod(i, cols)
        x = pad + c*(tile_w+pad); y = head + r*(tile_h+cap+pad)
        im = fit_image(os.path.join(RAW, kind, cid+'.png'), tile_w, tile_h)
        sheet.paste(im, (x, y))
        d.rectangle([x, y, x+tile_w-1, y+tile_h-1], outline=(52, 46, 66), width=1)
        nm = NAMES.get(cid, cid)
        d.text((x+4, y+tile_h+7), nm.upper()[:26], fill=(245, 240, 250), font=font(16))
        d.text((x+4, y+tile_h+27), cid, fill=(150, 146, 170), font=label_font(12))
    sheet.save(os.path.join(OUT, outname), optimize=True)
    return outname

# 1. contact sheet of all 16 at matching scale and light
make_sheet('contact', ORDER, 4, 300, 450, 'OUCH PHASE 9 CONTACT SHEET — ALL 16 FLYERS', f'Test build: {BUILD} · studio.html view=body angle=front pose=rest still=1 · 300×450 tiles, same scale, camera and light · 2026-12-20', 'contact-sheet.png')
make_sheet('faces', ORDER, 4, 300, 450, 'OUCH PHASE 9 FACE SHEET — ALL 16 FLYERS', f'Test build: {BUILD} · studio.html view=face angle=front pose=rest still=1 · 300×450 tiles, same face camera and light · 2026-12-20', 'face-sheet.png')

# 2. before (2026-12-06 baseline) / after sheet
def before_is_placeholder(cid):
    p = os.path.join(ROOT, 'files/before', cid+'-front.png')
    im = Image.open(p).convert('L')
    st = ImageStat.Stat(im)
    bright = sum(1 for v in im.getdata() if v > 70) / (im.width*im.height)
    return st.mean[0] < 14 and bright < 0.015

def before_tile(cid, w, h, label=True):
    if not before_is_placeholder(cid):
        return fit_image(os.path.join(ROOT, 'files/before', cid+'-front.png'), w, h), True
    tile = Image.new('RGB', (w, h), (20, 13, 16)); dd = ImageDraw.Draw(tile)
    dd.text((10, 10), 'BEFORE UNAVAILABLE', fill=(210, 140, 130), font=font(13))
    dd.text((10, 32), 'archived file is a', fill=(170, 140, 140), font=label_font(10))
    dd.text((10, 46), 'sign-in placeholder', fill=(170, 140, 140), font=label_font(10))
    return tile, False

cell_w, cell_h = 200, 290
cols = 4; pad = 12; head = 84; cap = 48; row_h = cell_h + cap
rows = math.ceil(len(ORDER)/cols)
W = cols*(2*cell_w + 24 + pad)+pad; H = head + rows*(row_h+pad)+pad
sheet = Image.new('RGB', (W, H), (8, 7, 12)); d = ImageDraw.Draw(sheet)
d.text((pad, 14), 'OUCH PHASE 9 — BEFORE / AFTER (ALL 16 FLYERS)', fill=(255, 214, 92), font=font(28))
d.text((pad, 52), f'BEFORE = files/before/*-front.png archived 2026-12-06 baseline · AFTER = Phase 8 build {BUILD} studio rest pose, same front angle · 2026-12-20', fill=(180, 176, 190), font=font(13, False))
for i, cid in enumerate(ORDER):
    r, c = divmod(i, cols)
    x = pad + c*(2*cell_w + 24 + pad); y = head + r*(row_h+pad)
    left, ok_before = before_tile(cid, cell_w, cell_h)
    right = fit_image(os.path.join(RAW, 'contact', cid+'.png'), cell_w, cell_h)
    sheet.paste(left, (x, y)); sheet.paste(right, (x+cell_w+4, y))
    d.rectangle([x, y, x+cell_w-1, y+cell_h-1], outline=(70, 50, 50), width=1)
    d.rectangle([x+cell_w+4, y, x+cell_w+4+cell_w-1, y+cell_h-1], outline=(45, 90, 70), width=1)
    d.text((x+4, y+cell_h+4), NAMES.get(cid, cid).upper()[:24], fill=(245, 240, 250), font=font(14))
    d.text((x+4, y+cell_h+24), 'BEFORE 2026-12-06' if ok_before else 'BEFORE UNAVAILABLE (PLACEHOLDER)', fill=(210, 150, 140), font=label_font(10))
    d.text((x+cell_w+8, y+cell_h+24), f'AFTER {BUILD}', fill=(140, 220, 170), font=label_font(10))
sheet.save(os.path.join(OUT, 'before-after-sheet.png'), optimize=True)

# 3. representative before/after clips (GIF): baseline still, then 8-frame after routine
CLIPS = [('emerald-ace', 'human / knight'), ('bonehead', 'skeleton'), ('jungle-jinx', 'prop / map'), ('chrome-reaper', 'machine / eyes')]
for cid, role in CLIPS:
    before_ok = not before_is_placeholder(cid)
    before, _ok = before_tile(cid, 360, 480)
    frames = []
    for src, hold, cap_text, cap_col in [(before, 14, (f'BEFORE · 2026-12-06 baseline · {NAMES.get(cid,cid)}' if before_ok else 'BEFORE unavailable · archive is a sign-in placeholder'), (235, 160, 150))] + [
        (os.path.join(RAW, 'routines', f'{cid}-{i}.png'), 2, f'AFTER · {BUILD} · {role} routine · t={round((3.0 if cid=="bonehead" else 3.6)*i/7,2)}s', (150, 225, 175)) for i in range(8)
    ]:
        im = (src.copy() if isinstance(src, Image.Image) else Image.open(src)).convert('RGB'); im.thumbnail((360, 480), Image.LANCZOS)
        canvas = Image.new('RGB', (400, 600), (8, 7, 12)); canvas.paste(im, ((400-im.width)//2, 50 + (480-im.height)//2))
        dd = ImageDraw.Draw(canvas)
        dd.text((10, 12), f'OUCH PHASE 9 · {cid}', fill=(255, 214, 92), font=font(16))
        dd.text((10, 548), cap_text[:52], fill=cap_col, font=font(12))
        dd.text((10, 568), 'FRAME FROM BEFORE/AFTER EVIDENCE CLIP — TEST BUILD', fill=(140, 138, 156), font=label_font(9))
        frames.extend([canvas]*hold)
    gif = os.path.join(OUT, f'clip-{cid}-before-after.gif')
    frames[0].save(gif, save_all=True, append_images=frames[1:], duration=90, loop=0, optimize=False)
    print('clip', os.path.basename(gif), len(frames))

# 4. backdrop luminance / busyness from the real paintings
src = open(os.path.join(ROOT, 'src/backdrops.js')).read()
backs = []
blocks = src.split("export const BACKDROPS = [")[1].split("\n];")[0].split("\n  {\n")[1:]
for blk in blocks:
    mid = re.search(r"id: '([^']+)'", blk); mname = re.search(r"name: '([^']+)'", blk); mimg = re.search(r"image: '([^']+)'", blk)
    if not (mid and mname and mimg): continue
    bid, name, img = mid.group(1), mname.group(1), mimg.group(1)
    p = os.path.join(ROOT, 'public', img.lstrip('/'))
    im = Image.open(p).convert('RGB'); w, h = im.size
    lum = Image.new('L', im.size); lum.putdata([round(0.2126*r + 0.7152*g + 0.0722*b) for r, g, b in im.getdata()])
    st = ImageStat.Stat(lum); full_mean = st.mean[0]; full_std = st.stddev[0]
    # stage centre where the flyer stands: x 28-72%, y 24-86%
    c = lum.crop((int(w*0.28), int(h*0.24), int(w*0.72), int(h*0.86)))
    cst = ImageStat.Stat(c); c_mean = cst.mean[0]; c_std = cst.stddev[0]
    # busyness: mean absolute horizontal+vertical gradient in the central region
    cd = list(c.getdata()); cw, ch = c.size
    gsum = 0; gn = 0
    for y in range(1, ch, 3):
        row = y*cw; prow = (y-1)*cw
        for x in range(1, cw, 3):
            gx = abs(cd[row+x]-cd[row+x-1]); gy = abs(cd[row+x]-cd[prow+x]); gsum += gx+gy; gn += 2
    busy = gsum/gn if gn else 0
    backs.append({'id': bid, 'name': name, 'file': img, 'size': [w, h], 'meanLuma': round(full_mean, 2), 'stdLuma': round(full_std, 2), 'centerMeanLuma': round(c_mean, 2), 'centerStdLuma': round(c_std, 2), 'centerBusyness': round(busy, 2)})
json.dump(backs, open(os.path.join(OUT, 'backdrop-metrics.json'), 'w'), indent=2)
backs_sorted = sorted(backs, key=lambda b: b['centerMeanLuma'])
lines = ['| Backdrop | ID | Mean luma | Centre mean | Centre std | Centre busyness |', '|---|---|---:|---:|---:|---:|']
for b in backs:
    lines.append(f"| {b['name']} | `{b['id']}` | {b['meanLuma']} | {b['centerMeanLuma']} | {b['centerStdLuma']} | {b['centerBusyness']} |")
open(os.path.join(OUT, 'backdrop-metrics.md'), 'w').write('\n'.join(lines) + '\n')
print('darkest centre', backs_sorted[0]['id'], backs_sorted[0]['centerMeanLuma'], 'brightest centre', backs_sorted[-1]['id'], backs_sorted[-1]['centerMeanLuma'], 'busiest', max(backs, key=lambda b: b['centerBusyness'])['id'])

# backdrop panel sheet for eye checks (all 12 thumbnails with metrics)
tw, th = 360, 240; cols = 3; pad = 14; head = 82; cap = 58
rows = math.ceil(len(backs)/cols); W = cols*(tw+pad)+pad; H = head+rows*(th+cap+pad)+pad
sheet = Image.new('RGB', (W, H), (8, 7, 12)); d = ImageDraw.Draw(sheet)
d.text((pad, 14), 'OUCH PHASE 9 — ALL 12 GALLERY BACKDROPS (paintings)', fill=(255, 214, 92), font=font(28))
d.text((pad, 52), 'Luminance 0-255 · centre = stage region x28-72% y24-86% · busyness = mean absolute gradient in centre · 2026-12-20', fill=(180, 176, 190), font=font(13, False))
for i, b in enumerate(backs):
    r, c = divmod(i, cols); x = pad + c*(tw+pad); y = head + r*(th+cap+pad)
    im = fit_image(os.path.join(ROOT, 'public', b['file'].lstrip('/')), tw, th)
    sheet.paste(im, (x, y)); d.rectangle([x, y, x+tw-1, y+th-1], outline=(52, 46, 66), width=1)
    d.text((x+4, y+th+6), f"{b['name']}  ({b['id']})", fill=(245, 240, 250), font=font(15))
    d.text((x+4, y+th+29), f"mean {b['meanLuma']} · centre {b['centerMeanLuma']} ±{b['centerStdLuma']} · busy {b['centerBusyness']}", fill=(160, 158, 178), font=label_font(12))
sheet.save(os.path.join(OUT, 'backdrop-sheet.png'), optimize=True)
print('done')
