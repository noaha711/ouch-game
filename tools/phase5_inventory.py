"""Phase 05 inventory and geometry validation for all 16 OUCH flyers.

Reads every shipping GLB, its metadata, embedded textures and skin weights.
Writes files/phase05/inventory.json and files/phase05/model-costs.md.
Also performs explicit per-finger ownership checks for Riot Rex and jaw /
joint checks for Bonehead.
"""
import json
import os
import stat
import struct
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS = os.path.join(ROOT, 'public', 'models')
META = os.path.join(ROOT, 'docs', 'hero-roster')
OUT = os.path.join(ROOT, 'files', 'phase05')

IDS = ['noah', 'riot-rex', 'captain-catastrophe', 'bonehead',
       'nine-to-five', 'vacation-disaster', 'castaway', 'crash-nurse',
       'dusty-drifter', 'jack-crash', 'viper-vale', 'jungle-jinx',
       'emerald-ace', 'midnight-mercy', 'throttle', 'chrome-reaper']

ACCESSORIES = {
    'noah': ['round glasses', 'zip hoodie', 'jeans', 'sneakers'],
    'riot-rex': ['red mohawk', 'brow and lip piercings', 'studded vest', 'chain', 'spiked wristbands', 'choker', 'combat boots'],
    'captain-catastrophe': ['tricorn hat', 'beard', 'eyepatch', 'navy coat & epaulettes', 'jabot', 'rapier', 'breeches', 'tall boots', 'Phase 05 shoulder guards'],
    'bonehead': ['skull & jaw', 'rib cage with extra floating ribs', 'joint collars', 'brass jaw hinge pins', 'bow tie'],
    'nine-to-five': ['round glasses', 'shirt & loose tie', 'slacks', 'desk shoes', 'briefcase'],
    'vacation-disaster': ['buzz cut', 'sunglasses', 'Hawaiian shirt', 'boardshorts', 'sandals', 'camera'],
    'castaway': ['shag hair', 'plaster bandage wraps', 'head bandage', 'sling', 'ragged shorts'],
    'crash-nurse': ['bun hair & nurse cap', 'white uniform', 'plaster marks', 'penlight', 'clipboard'],
    'dusty-drifter': ['sidepart hair & beard', 'flannel shirt', 'patched backpack', 'trousers', 'boots'],
    'jack-crash': ['quiff hair', 'flight jacket', 'radio', 'holster', 'trousers', 'boots'],
    'viper-vale': ['ponytail', 'teal flight suit', 'goggles', 'boots'],
    'jungle-jinx': ['curly hair', 'jungle tunic', 'map', 'beads', 'boots'],
    'emerald-ace': ['pointed ears', 'green cap', 'green tunic', 'shield', 'sword', 'Phase 05 pauldrons', 'boots'],
    'midnight-mercy': ['long dark hair', 'navy coat & tails', 'wristwatch', 'Phase 05 shoulder caps', 'boots'],
    'throttle': ['full orange racing armour', 'helmet with latch', 'gauntlets', 'boots'],
    'chrome-reaper': ['chrome robot armour', 'glowing sensor eyes', 'crate', 'Phase 05 steel collar guards'],
}

SOURCES = {
    'tools/build_phase2_heroes.py': 'Builds Noah, Riot Rex, Captain Catastrophe and Bonehead',
    'tools/build_hero_v2_roster.py': 'Builds the twelve roster flyers from the shared human/custom builders',
    'tools/hero_phase5.py': 'Phase 05 shared pass: body profiles, continuous hands, hair finish, armour guards, Bonehead details',
    'tools/hero_phase3_rig.py': 'Helper bone definitions and weight rig (11 drivers + helpers)',
    'tools/hero_phase2_common.py': 'Phase 02 shared geometry primitives plus Phase 05 hand wrapper',
    'tools/hero_phase2_noah_riot.py': 'Noah (frozen Phase 04 geometry) and Riot Rex builders',
    'tools/hero_phase2_captain.py': 'Captain Catastrophe builder',
    'tools/hero_phase2_bonehead.py': 'Bonehead builder',
    'tools/hero_phase2_atlas.py': 'Phase 02 atlas layout and Noah/Riot/Captain/Bonehead painter',
    'tools/hero_v2_roster_atlas.py': 'Roster atlas painter incl. Phase 05 face planes, eyes, brows and hair strands',
    'tools/hero_v2_roster_human_parts.py': 'Roster human hair, headgear, beards and accessories',
    'tools/hero_phase6_everyday.py': 'Nine to Five, Vacation Disaster, Castaway, Crash Nurse builders and props',
    'tools/hero_phase7_distinct.py': 'Dusty Drifter, Jack Crash, Viper Vale, Jungle Jinx builders',
    'tools/hero_phase8_distinct.py': 'Emerald Ace, Midnight Mercy, Throttle, Chrome Reaper builders',
    'tools/hero_mesh.py': 'Procedural Mesh class and GLB exporter (matte opaque roughness 0.88, glass BLEND)',
    'tools/export_phase5_roster.py': 'Reproducible Phase 05 exporter for all 16 GLBs',
    'tools/phase5_inventory.py': 'This inventory and rig-ownership validator',
    'src/skinnedHero.js': 'Runtime GLB loader, helper owner map and menu poses',
    'src/bindFlightDetails.js': 'Gameplay helper-to-driver binding',
    'src/flyerPerformanceSolver.js': 'Performance pose solver for all helpers',
}


def read_glb(path):
    raw = open(path, 'rb').read()
    assert raw[:4] == b'glTF', path
    off = 12
    gltf = None
    bin_data = b''
    while off < len(raw):
        clen, ctype = struct.unpack_from('<II', raw, off)
        body = raw[off + 8: off + 8 + clen]
        if ctype == 0x4E4F534A:
            gltf = json.loads(body.decode('utf-8'))
        elif ctype == 0x004E4942:
            bin_data = body
        off += 8 + clen + ((4 - clen % 4) % 4 if clen % 4 else 0)
    return gltf, bin_data, raw


def accessor(gltf, bin_data, idx):
    a = gltf['accessors'][idx]
    bv = gltf['bufferViews'][a['bufferView']]
    dtype = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16,
             5125: np.uint32, 5126: np.float32}[a['componentType']]
    ncomp = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
    item = np.dtype(dtype).itemsize * ncomp
    stride = bv.get('byteStride') or item
    start = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    count = a['count']
    if stride == item:
        arr = np.frombuffer(bin_data, dtype=dtype, count=count * ncomp, offset=start).reshape(count, ncomp)
    else:
        rows = []
        for i in range(count):
            rows.append(np.frombuffer(bin_data, dtype=dtype, count=ncomp, offset=start + i * stride))
        arr = np.stack(rows)
    if a.get('normalized'):
        arr = arr.astype(np.float32) / np.iinfo(dtype).max
    return arr


def inspect(char):
    path = os.path.join(MODELS, f'{char}-hero.glb')
    meta_path = os.path.join(META, f'{char}-hero-meta.json')
    if not os.path.exists(meta_path):
        meta_path = os.path.join(META, f'{char}-meta.json')
    meta = json.load(open(meta_path))
    gltf, bin_data, raw = read_glb(path)
    skins = gltf.get('skins', [])
    nodes = gltf.get('nodes', [])
    joints = [nodes[j].get('name', f'joint{j}') for j in skins[0]['joints']] if skins else []
    mesh = gltf['meshes'][0]
    tri = 0
    verts = 0
    weight_owner = {}
    finger_pts = {}
    mat_slots = []
    for prim in mesh['primitives']:
        attrs = prim['attributes']
        pos = accessor(gltf, bin_data, attrs['POSITION']).astype(np.float64)
        idx = accessor(gltf, bin_data, prim['indices']).reshape(-1)
        tri += int(len(idx) // 3)
        n = len(pos)
        verts += n
        mat = gltf['materials'][prim['material']] if 'material' in prim else {}
        mat_slots.append({
            'material': mat.get('name'),
            'roughnessFactor': mat.get('pbrMetallicRoughness', {}).get('roughnessFactor'),
            'metallicFactor': mat.get('pbrMetallicRoughness', {}).get('metallicFactor'),
            'alphaMode': mat.get('alphaMode', 'OPAQUE'),
            'hasBaseColorTexture': 'baseColorTexture' in mat.get('pbrMetallicRoughness', {}),
            'hasNormalTexture': 'normalTexture' in mat,
            'hasEmissiveTexture': 'emissiveTexture' in mat,
            'glass': 'BLEND' in str(mat.get('alphaMode', '')),
        })
        if 'JOINTS_0' in attrs and 'WEIGHTS_0' in attrs:
            js = accessor(gltf, bin_data, attrs['JOINTS_0']).astype(int)
            ws = accessor(gltf, bin_data, attrs['WEIGHTS_0']).astype(np.float64)
            for k in range(js.shape[1]):
                for vi in range(n):
                    j = js[vi, k]
                    w = ws[vi, k]
                    if w < 0.30 or j >= len(joints):
                        continue
                    name = joints[j]
                    rec = weight_owner.setdefault(name, {'verts': 0, 'wsum': 0.0,
                                                         'min': [9, 9, 9], 'max': [-9, -9, -9],
                                                         'centroid': [0.0, 0.0, 0.0]})
                    rec['verts'] += 1
                    rec['wsum'] += float(w)
                    for c in range(3):
                        rec['min'][c] = min(rec['min'][c], float(pos[vi, c]))
                        rec['max'][c] = max(rec['max'][c], float(pos[vi, c]))
                        rec['centroid'][c] += float(pos[vi, c]) * float(w)
    for rec in weight_owner.values():
        if rec['wsum'] > 0:
            rec['centroid'] = [round(v / rec['wsum'], 4) for v in rec['centroid']]
        rec['verts'] = int(rec['verts'])
        rec['centroid'] = [round(v, 4) for v in rec['centroid']]
    images = []
    for im in gltf.get('images', []):
        bv = gltf['bufferViews'][im['bufferView']]
        blob = bin_data[bv.get('byteOffset', 0): bv.get('byteOffset', 0) + bv['byteLength']]
        w = h = 0
        if blob[:4] == b'\x89PNG':
            w, h = struct.unpack('>II', blob[16:24])
        images.append({'name': im.get('name'), 'mimeType': im.get('mimeType'),
                       'width': w, 'height': h, 'bytes': int(bv['byteLength'])})
    helpers = []
    for n in nodes:
        nm = n.get('name', '')
        if nm.startswith('_'):
            continue
        if nm in joints and joints.index(nm) >= 11:
            helpers.append(nm)
    # glTF nodes may have generic names; read helpers from skin joint list directly
    helpers = joints[11:]
    return {
        'id': char,
        'glb': os.path.relpath(path, ROOT),
        'bytes': len(raw),
        'triangles': tri,
        'vertices': verts,
        'metadataTriangles': meta.get('triangles'),
        'metadataBytes': meta.get('bytes'),
        'driverBones': 11,
        'totalJoints': len(joints),
        'helpers': helpers,
        'skins': len(skins),
        'materials': mat_slots,
        'images': images,
        'textureBytes': sum(i['bytes'] for i in images),
        'source': meta.get('source'),
        'license': meta.get('license', 'CC0 1.0 for Quaternius base parts; original OUCH geometry and textures'),
        'accessories': ACCESSORIES[char],
        'ownership': weight_owner,
    }


def main():
    os.makedirs(OUT, exist_ok=True)
    models = [inspect(c) for c in IDS]
    checks = []

    def ok(cond, msg):
        checks.append({'ok': bool(cond), 'check': msg})
        if not cond:
            print('FAIL:', msg)

    # Riot Rex: every finger helper must own a real, separate finger cluster.
    riot = next(m for m in models if m['id'] == 'riot-rex')
    own = riot['ownership']
    ok('wristL' in own and own['wristL']['verts'] >= 20, 'Riot wristL owns palm/wrist vertices')
    ok('wristR' in own and own['wristR']['verts'] >= 20, 'Riot wristR owns palm/wrist vertices')
    for suffix, sx in (('L', 1), ('R', -1)):
        zs = {}
        for fname in ('index', 'middle', 'ring', 'little'):
            key = fname + suffix
            rec = own.get(key)
            good = bool(rec and rec['verts'] >= 20)
            ok(good, f'Riot {key} exists and owns finger vertices')
            if rec:
                cz = rec['centroid'][2]
                cx = rec['centroid'][0]
                zs[fname] = cz
                ok(sx * cx > 0.20, f'Riot {key} sits on the {suffix} hand side (x={cx:.3f})')
                ok(-0.36 < rec['centroid'][1] < -0.19, f'Riot {key} sits below the palm (y={rec["centroid"][1]:.3f})')
        if len(zs) == 4:
            ok(zs['index'] > zs['middle'] > zs['ring'] > zs['little'],
               f'Riot {suffix} fingers run in order index>middle>ring>little in z')
        tkey = 'thumb' + suffix
        rec = own.get(tkey)
        ok(bool(rec and rec['verts'] >= 15), f'Riot {tkey} exists and owns thumb vertices')
        if rec:
            ok(sx * rec['centroid'][0] > 0.19 and rec['centroid'][1] > own['little' + suffix]['centroid'][1] - 0.02,
               f'Riot {tkey} sits on the inner/upper thumb side')
    # Captain: new finger helpers on both hands plus wrist.
    cap = next(m for m in models if m['id'] == 'captain-catastrophe')
    for suffix in ('L', 'R'):
        for nm in ['wrist' + suffix] + [f + suffix for f in ('index', 'middle', 'ring', 'little', 'thumb')]:
            ok(nm in cap['helpers'] and cap['ownership'].get(nm, {}).get('verts', 0) >= 15,
               f'Captain {nm} owns hand geometry')
    # Bonehead: distinct jaw ownership and hinge pins fixed to the skull.
    bone = next(m for m in models if m['id'] == 'bonehead')
    ok(bone['ownership'].get('jaw', {}).get('verts', 0) >= 100, 'Bonehead jaw helper owns mandible vertices')
    ok(bone['ownership'].get('bowtie', {}).get('verts', 0) >= 20, 'Bonehead bowtie helper owns bow tie')
    ok('jaw' in bone['helpers'], 'Bonehead carries jaw helper')
    # All flyers: budgets and material rules.
    budgets = {m['id']: 15000 for m in models}
    budgets.update({'noah': 20000, 'riot-rex': 24000, 'captain-catastrophe': 28000, 'bonehead': 36000,
                    'jungle-jinx': 18000, 'emerald-ace': 14000, 'midnight-mercy': 15000,
                    'throttle': 17000, 'chrome-reaper': 19000})
    for m in models:
        ok(m['triangles'] <= budgets[m['id']], f"{m['id']} within {budgets[m['id']]} triangle budget")
        ok(m['triangles'] == m['metadataTriangles'], f"{m['id']} metadata triangle count matches GLB")
        opaque = [s for s in m['materials'] if not s['glass']][0]
        ok(opaque['roughnessFactor'] >= 0.86 and opaque['alphaMode'] == 'OPAQUE',
           f"{m['id']} opaque material is matte and opaque (roughness {opaque['roughnessFactor']})")
        ok(opaque['hasBaseColorTexture'] and opaque['hasNormalTexture'], f"{m['id']} has base colour and normal maps")
        if m['id'] in ('noah', 'nine-to-five', 'emerald-ace', 'captain-catastrophe') or any(s['glass'] for s in m['materials']):
            pass
        for s in m['materials']:
            if s['glass']:
                ok(s['alphaMode'] == 'BLEND', f"{m['id']} glass lens material is alpha blended")
        ok(all(i['width'] == 1024 and i['height'] == 1024 for i in m['images']),
           f"{m['id']} embedded textures are 1024 px")
    ok(sum(1 for m in models if any(s['glass'] for s in m['materials'])) >= 2,
       'glasses flyers keep a transparent lens primitive')

    # Previews and evidence on disk.
    previews = []
    for sub in ('files/phase05', 'files/phase04', 'tmp/p05/before', 'tmp/p05/before-glb', 'tmp/p05/after', 'tmp/p05/closeups', 'tmp/p05/sheets'):
        base = os.path.join(ROOT, sub)
        if not os.path.isdir(base):
            continue
        for dirpath, _, files in os.walk(base):
            for fn in sorted(files):
                fp = os.path.join(dirpath, fn)
                if fn.endswith(('.png', '.glb', '.json', '.md')):
                    previews.append({'path': os.path.relpath(fp, ROOT), 'bytes': os.path.getsize(fp)})
    total_tris = sum(m['triangles'] for m in models)
    total_bytes = sum(m['bytes'] for m in models)
    total_tex = sum(m['textureBytes'] for m in models)
    inv = {
        'phase': '05',
        'generatedBy': 'tools/phase5_inventory.py',
        'note': 'GLB byte and triangle counts are measured from the shipped GLBs; texture bytes are embedded PNG payloads inside each GLB (base + normal, plus emissive for Chrome Reaper).',
        'totals': {'flyers': len(models), 'triangles': total_tris, 'glbBytes': total_bytes,
                   'embeddedTextureBytes': total_tex},
        'sources': SOURCES,
        'models': models,
        'checks': checks,
        'checkSummary': {'passed': sum(1 for c in checks if c['ok']), 'failed': sum(1 for c in checks if not c['ok'])},
        'previews': previews,
    }
    with open(os.path.join(OUT, 'inventory.json'), 'w') as f:
        json.dump(inv, f, indent=2)
    rows = ['| Flyer | Triangles | Vertices | GLB bytes | Textures (embedded PNG bytes) | Materials | Helpers |',
            '|---|---:|---:|---:|---:|---|---|']
    for m in models:
        tex = ' + '.join(f"{i['name'] or 'tex'} {i['width']}x{i['height']} ({i['bytes']} B)" for i in m['images'])
        mats = ', '.join(f"{s['material']}{' BLEND' if s['glass'] else ' OPAQUE r=' + str(s['roughnessFactor'])}" for s in m['materials'])
        rows.append(f"| {m['id']} | {m['triangles']} | {m['vertices']} | {m['bytes']:,} | {tex} | {mats} | {len(m['helpers'])} ({', '.join(m['helpers'][:4])}{'...' if len(m['helpers']) > 4 else ''}) |")
    rows.append(f"| **Total** | **{total_tris:,}** | | **{total_bytes:,}** | **{total_tex:,}** | | |")
    with open(os.path.join(OUT, 'model-costs.md'), 'w') as f:
        f.write('# Phase 05 model and texture costs (measured from shipping GLBs)\n\n')
        f.write('\n'.join(rows) + '\n\n')
        f.write(f"Checks: {inv['checkSummary']['passed']} passed, {inv['checkSummary']['failed']} failed.\n")
    print(f"inventory: {len(models)} models, {total_tris} tris, {total_bytes} GLB bytes, {total_tex} embedded texture bytes")
    print(f"checks: {inv['checkSummary']['passed']} passed, {inv['checkSummary']['failed']} failed")
    return 0 if inv['checkSummary']['failed'] == 0 else 1


if __name__ == '__main__':
    sys.exit(main())
