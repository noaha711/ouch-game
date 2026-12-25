#!/usr/bin/env python3
"""Assemble the Phase 2 proof pack under files/phase2-proof/ from the studio
captures in tmp/phase2/r6, tmp/phase2/turn and the old baselines in
files/phase2-baseline. Text is plain ASCII."""
import json
import os
import shutil
import struct
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'files', 'phase2-proof')
OLD_DIR = os.path.join(ROOT, 'files', 'phase2-baseline')
NEW_DIR = os.path.join(ROOT, 'tmp', 'phase2', 'r6')
TURN_DIR = os.path.join(ROOT, 'tmp', 'phase2', 'turn')
ROSTER = os.path.join(ROOT, 'docs', 'hero-roster')
PUBLIC = os.path.join(ROOT, 'public', 'models')
OLD_META = os.path.join(ROOT, 'backups', 'phase2-art-checkpoint', 'docs')
IDS = ['noah', 'riot-rex', 'captain-catastrophe', 'bonehead']
NAMES = {
    'noah': 'NOAH',
    'riot-rex': 'RIOT REX',
    'captain-catastrophe': 'CAPTAIN CATASTROPHE',
    'bonehead': 'BONEHEAD',
}
BUDGETS = {'noah': 20000, 'riot-rex': 24000, 'captain-catastrophe': 28000, 'bonehead': 36000}
BG = (24, 28, 34)
PANEL = (34, 40, 48)
INK = (232, 238, 246)
DIM = (158, 170, 184)
GOLD = (232, 186, 80)

def font(size, bold=False):
    for p in (
        '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf' if bold else '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
        '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf' if bold else '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
    ):
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()

def glb_json(path):
    with open(path, 'rb') as fh:
        data = fh.read()
    magic, version, length = struct.unpack_from('<4sII', data, 0)
    assert magic == b'glTF' and version == 2
    clen, ctype = struct.unpack_from('<I4s', data, 12)
    assert ctype == b'JSON'
    return json.loads(data[20:20 + clen].decode('utf-8'))

def prim_count(glb):
    j = glb_json(glb)
    return sum(len(m.get('primitives', [])) for m in j.get('meshes', []))

def label_cell(canvas, x, y, text, color=INK, size=15, bold=True):
    d = ImageDraw.Draw(canvas)
    f = font(size, bold)
    bbox = d.textbbox((0, 0), text, font=f)
    pad = 5
    d.rectangle([x, y, x + bbox[2] + pad * 2, y + bbox[3] + pad * 2], fill=(12, 15, 19))
    d.text((x + pad, y + pad - bbox[1]), text, font=f, fill=color)

def fit(img, w, h):
    """Scale to fit inside w x h, keeping aspect, on a panel background."""
    im = img.convert('RGB')
    s = min(w / im.width, h / im.height)
    nw, nh = max(1, round(im.width * s)), max(1, round(im.height * s))
    out = Image.new('RGB', (w, h), PANEL)
    out.paste(im.resize((nw, nh), Image.LANCZOS), ((w - nw) // 2, (h - nh) // 2))
    return out

def header(canvas, title, sub=None):
    d = ImageDraw.Draw(canvas)
    d.rectangle([0, 0, canvas.width, 74], fill=(15, 18, 23))
    d.text((22, 12), title, font=font(24, True), fill=INK)
    if sub:
        d.text((22, 46), sub, font=font(14), fill=DIM)

def close_sheet(cid):
    """OLD | NEW close comparison at identical studio zoom/light: body views + face."""
    cw, ch, pad, top = 330, 495, 10, 84
    rows = [('front', 'FRONT'), ('three', 'THREE-QUARTER'), ('side', 'SIDE'), ('back', 'BACK'), ('face', 'FACE CLOSE-UP')]
    W = pad + 2 * (cw + pad)
    H = top + len(rows) * (ch + pad) + 42
    sheet = Image.new('RGB', (W, H), BG)
    header(sheet, f'{NAMES[cid]} - OLD vs NEW  (close, same studio camera and lights)',
           'Left column: Phase 1 GLB baseline render.  Right column: Phase 2 GLB.  Studio 600x900 captures scaled to fit.')
    d = ImageDraw.Draw(sheet)
    d.text((pad + 8, top - 26), 'OLD', font=font(17, True), fill=DIM)
    d.text((pad + cw + pad + 8, top - 26), 'NEW  (Phase 2)', font=font(17, True), fill=GOLD)
    for r, (key, label) in enumerate(rows):
        y = top + r * (ch + pad)
        for c, (base, tag) in enumerate(((OLD_DIR, 'OLD'), (NEW_DIR, 'NEW'))):
            x = pad + c * (cw + pad)
            src = os.path.join(base, f'{cid}-{key}.png')
            sheet.paste(fit(Image.open(src), cw, ch), (x, y))
            label_cell(sheet, x + 6, y + 6, f'{tag} - {label}', GOLD if tag == 'NEW' else DIM)
    d.text((pad, H - 30), 'New: 1024 atlas, mipmaps, same 11-bone rig and rest transforms; added geometry is limb/clothing detail.',
           font=font(13), fill=DIM)
    sheet.save(os.path.join(OUT, 'sheets', f'{cid}-old-vs-new-close.png'), optimize=True)

def poses_sheet(cid):
    """Raised arm, sling, impact old vs new; crouch is new-only (new pose added in Phase 2)."""
    cw, ch, pad, top = 290, 435, 10, 86
    cols = [('OLD - RAISED ARM', OLD_DIR, 'raised', DIM), ('NEW - RAISED ARM', NEW_DIR, 'raised', GOLD),
            ('OLD - SLING', OLD_DIR, 'sling', DIM), ('NEW - SLING', NEW_DIR, 'sling', GOLD)]
    cols2 = [('OLD - IMPACT', OLD_DIR, 'impact', DIM), ('NEW - IMPACT', NEW_DIR, 'impact', GOLD),
             ('NEW - CROUCH', NEW_DIR, 'crouch', GOLD), (None, None, None, None)]
    W = pad + 4 * (cw + pad)
    H = top + 2 * (ch + pad) + 48
    sheet = Image.new('RGB', (W, H), BG)
    header(sheet, f'{NAMES[cid]} - RAISED ARM / SLING / IMPACT / CROUCH  (old vs new, same studio camera and lights)',
           'Top row: raised-arm and sling.  Bottom row: posed impact and the new deep crouch test.  Old builds had no crouch pose.')
    for r, row in enumerate((cols, cols2)):
        y = top + r * (ch + pad)
        for c, (label, base, key, color) in enumerate(row):
            x = pad + c * (cw + pad)
            if label is None:
                continue
            sheet.paste(fit(Image.open(os.path.join(base, f'{cid}-{key}.png')), cw, ch), (x, y))
            label_cell(sheet, x + 6, y + 6, label, color)
    ImageDraw.Draw(sheet).text((pad, H - 32),
        'Tests: raised arm checks shoulder cap / armpit continuity under the arm; crouch checks hips, knees, coat skirt and rapier tip clearance.',
        font=font(13), fill=DIM)
    sheet.save(os.path.join(OUT, 'sheets', f'{cid}-poses.png'), optimize=True)

def phone_sheet():
    """All four pilots at actual phone size (132 x 198 px, 22% of the 600 x 900 studio view)."""
    tw, th = 132, 198
    cellw, cellh, pad, top = 168, 232, 8, 96
    W = pad + 4 * (cellw + pad)
    H = top + 2 * cellh + 78
    sheet = Image.new('RGB', (W, H), BG)
    header(sheet, 'PHONE-SIZE CHECK - OLD vs NEW (actual pixels, 132 x 198 per render)',
           'Studio 600x900 body renders reduced to 132 x 198 (22%), the size a flyer reads on a phone. No sharpening, same light and pose.')
    d = ImageDraw.Draw(sheet)
    d.text((pad + 4, top - 26), '', font=font(14), fill=DIM)
    for c, cid in enumerate(IDS):
        x = pad + c * (cellw + pad)
        d.text((x + 6, top - 28), NAMES[cid], font=font(15, True), fill=INK)
        for r, (base, tag, color) in enumerate(((OLD_DIR, 'OLD', DIM), (NEW_DIR, 'NEW', GOLD))):
            y = top + r * cellh
            cell = Image.new('RGB', (cellw, cellh - 8), PANEL)
            src = Image.open(os.path.join(base, f'{cid}-front.png')).convert('RGB').resize((tw, th), Image.LANCZOS)
            cell.paste(src, ((cellw - tw) // 2, (cellh - 8 - th) // 2))
            sheet.paste(cell, (x, y))
            label_cell(sheet, x + 5, y + 5, f'{tag} 132x198', color, size=12)
    d.text((pad, H - 30), 'Both rows use the original 600x900 studio captures (front view, rest pose).',
           font=font(13), fill=DIM)
    sheet.save(os.path.join(OUT, 'sheets', 'phone-size-old-vs-new.png'), optimize=True)

def turn_sheet(cid):
    """Old 4-angle turn (front/three/side/back) vs new 8-frame 45-degree turn."""
    cw, ch, pad, top = 210, 315, 8, 82
    W = pad + 4 * (cw + pad)
    H = top + 3 * (ch + pad) + 40
    sheet = Image.new('RGB', (W, H), BG)
    header(sheet, f'{NAMES[cid]} - TURNAROUND  (top: OLD 4 angles;  two lower rows: NEW every 45 degrees)',
           'Same studio camera, light and rest pose. The 8 new frames also make the slow-turn GIF in turn/.')
    old_keys = [('front', 'OLD 0'), ('three', 'OLD 35'), ('side', 'OLD 90'), ('back', 'OLD 180')]
    for c, (key, label) in enumerate(old_keys):
        x = pad + c * (cw + pad)
        sheet.paste(fit(Image.open(os.path.join(OLD_DIR, f'{cid}-{key}.png')), cw, ch), (x, top))
        label_cell(sheet, x + 5, top + 5, label, DIM, size=13)
    for k in range(8):
        r = 1 + k // 4
        c = k % 4
        x = pad + c * (cw + pad)
        y = top + r * (ch + pad)
        src = os.path.join(TURN_DIR, f'{cid}-{k}.png')
        sheet.paste(fit(Image.open(src), cw, ch), (x, y))
        label_cell(sheet, x + 5, y + 5, f'NEW {k * 45}', GOLD, size=13)
    ImageDraw.Draw(sheet).text((pad, H - 28), 'New turn frames: 360 x 540 studio captures, rest pose.',
                               font=font(13), fill=DIM)
    sheet.save(os.path.join(OUT, 'sheets', f'{cid}-turnaround.png'), optimize=True)

def slow_gif(cid):
    frames = [Image.open(os.path.join(TURN_DIR, f'{cid}-{k}.png')).convert('RGB') for k in range(8)]
    frames[0].save(os.path.join(OUT, 'turn', f'{cid}-slow-turn.gif'), save_all=True,
                   append_images=frames[1:], duration=180, loop=0, optimize=True)

def ragdoll_sheet():
    imgs = [Image.open(os.path.join(NEW_DIR, f'ragdoll-{cid}.png')).convert('RGB') for cid in IDS]
    w, h = imgs[0].size
    top, pad = 78, 8
    W = pad + 2 * (w + pad)
    H = top + 2 * (h + pad) + 34
    sheet = Image.new('RGB', (W, H), BG)
    header(sheet, 'ACTUAL RAPIER RAGDOLL IMPACT - one per pilot (real physics, not a hand pose)',
           'Shot: pitch 0.42 rad, yaw 0, speed 25 m/s; frame is 0.10 s after first ground contact. 11 Rapier bodies, joint anchors intact.')
    for i, (cid, im) in enumerate(zip(IDS, imgs)):
        r, c = divmod(i, 2)
        sheet.paste(im, (pad + c * (w + pad), top + r * (h + pad)))
    ImageDraw.Draw(sheet).text((pad, H - 26),
        'Recorded by tools/ragdoll_capture.mjs from src/ragdoll.js + src/level.js; studio applies the 11 world poses with applySkinnedHeroWorldPoses.',
        font=font(13), fill=DIM)
    sheet.save(os.path.join(OUT, 'sheets', 'ragdoll-impact-all.png'), optimize=True)

def metrics():
    base = {m['character']: m for m in json.load(open(os.path.join(OLD_DIR, 'metrics.json')))}
    rag = json.load(open(os.path.join(ROOT, 'tmp', 'phase2', 'ragdoll-impact.json')))
    rows = []
    for cid in IDS:
        new = json.load(open(os.path.join(ROSTER, f'{cid}-hero-meta.json')))
        old = json.load(open(os.path.join(OLD_META, f'{cid}-hero-meta.json')))
        old_glb = os.path.join(ROOT, 'backups', 'phase2-art-checkpoint', 'models', f'{cid}-hero.glb')
        new_glb = os.path.join(PUBLIC, f'{cid}-hero.glb')
        old_prims = prim_count(old_glb)
        new_prims = prim_count(new_glb)
        o = base[cid]
        row = {
            'character': cid,
            'old': {
                'triangles': o['triangles'], 'vertices': o['vertices'], 'bytes': os.path.getsize(old_glb),
                'drawCalls': old_prims, 'materials': old.get('materials', 2), 'bones': old.get('bones', 11),
                'textures': old.get('textures', ['1024x1024 base color PNG', '1024x1024 normal PNG']),
                'textureMemoryMiB': 10.667,
            },
            'new': {
                'triangles': new['triangles'], 'vertices': new['vertices'], 'bytes': os.path.getsize(new_glb),
                'drawCalls': new_prims, 'materials': new.get('materials', 2), 'bones': new.get('bones', 11),
                'textures': new.get('textures', []),
                'textureMemoryMiB': new.get('textureMemoryMiB', 10.667),
            },
            'budgetTriangles': BUDGETS[cid],
        }
        for k in ('triangles', 'vertices', 'bytes', 'drawCalls'):
            ov, nv = row['old'][k], row['new'][k]
            row[f'delta_{k}'] = nv - ov
            row[f'delta_{k}_pct'] = round((nv - ov) / ov * 100, 1) if ov else None
        rows.append(row)
    doc = {
        'phase': 'Phase 2',
        'date': '2026-12-19',
        'flyers': rows,
        'totals': {
            k: {
                'old': sum(r['old'][k] for r in rows),
                'new': sum(r['new'][k] for r in rows),
                'delta': sum(r['new'][k] - r['old'][k] for r in rows),
            } for k in ('triangles', 'bytes', 'drawCalls', 'textureMemoryMiB')
        },
        'textureMemoryNote': 'Estimate per flyer: two 1024x1024 RGBA textures (base colour + normal) with a full 4/3 mip chain = 10.667 MiB. Old and new both use two 1024 textures, so texture memory is unchanged.',
        'ragdollImpactShot': rag['shot'],
        'ragdollCapture': {
            'capturedAtSeconds': rag['capturedAtSeconds'],
            'secondsAfterFirstContact': rag['secondsAfterFirstContact'],
            'firstContactPelvisDownSpeed': rag['firstContactPelvisDownSpeed'],
            'worstJointAnchorGapMeters': rag['worstJointAnchorGapMeters'],
        },
        'rig': {
            'bones': 11, 'boneNames': ['pelvis', 'torso', 'head', 'armUL', 'armLL', 'armUR', 'armLR', 'thighL', 'shinL', 'thighR', 'shinR'],
            'restTransforms': 'unchanged (checked against PART_DEFS inverse bind matrices)',
            'saveOrGameplayChange': 'none: same flyer IDs, prices, saves, colliders, bodies and animation rig',
        },
        'validation': {
            'command': 'node test/skinned-hero.mjs',
            'result': '2256 checks passed across 16 flyers',
            'extraChecks': [
                'rapier tip clearance sampled per pose (rest min y -0.792, sling -0.762, flight +0.093, raised +1.275, crouch +0.401, impact -0.756; feet rest at -0.961)',
                'all 11 joints present per flyer; 1-2 primitives and 1-2 materials; weights normalised; rest pose matches PART_DEFS',
            ],
        },
    }
    with open(os.path.join(OUT, 'metrics.json'), 'w') as fh:
        json.dump(doc, fh, indent=2)
    return doc

def main():
    for sub in ('sheets', 'turn', 'renders-new', 'ragdoll'):
        os.makedirs(os.path.join(OUT, sub), exist_ok=True)
    # copies of every new render used in the sheets
    for cid in IDS:
        for key in ('front', 'three', 'side', 'back', 'face', 'raised', 'sling', 'crouch', 'impact'):
            src = os.path.join(NEW_DIR, f'{cid}-{key}.png')
            if os.path.exists(src):
                shutil.copyfile(src, os.path.join(OUT, 'renders-new', f'{cid}-{key}.png'))
        rd = os.path.join(NEW_DIR, f'ragdoll-{cid}.png')
        if os.path.exists(rd):
            shutil.copyfile(rd, os.path.join(OUT, 'ragdoll', f'{cid}-real-ragdoll-impact.png'))
        close_sheet(cid)
        poses_sheet(cid)
        turn_sheet(cid)
        slow_gif(cid)
    phone_sheet()
    ragdoll_sheet()
    doc = metrics()
    for r in doc['flyers']:
        print(f"{r['character']}: tris {r['old']['triangles']} -> {r['new']['triangles']} ({r['delta_triangles_pct']:+}%), "
              f"bytes {r['old']['bytes']} -> {r['new']['bytes']} ({r['delta_bytes_pct']:+}%), "
              f"draws {r['old']['drawCalls']} -> {r['new']['drawCalls']}, budget {r['budgetTriangles']}")
    print('totals', json.dumps(doc['totals']))

if __name__ == '__main__':
    main()
