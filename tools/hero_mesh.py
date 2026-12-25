"""Shared mesh, skinning and GLB export helpers for the Phase 2 hero pipeline.

Pure Python + NumPy: no Blender is needed. The generated GLB is a normal glTF
2.0 binary asset with one skinned mesh, two materials and embedded textures.
"""
import json
import struct
import numpy as np

BONES = [
    ('pelvis', (0.0, 0.0, 0.0)),
    ('torso', (0.0, 0.3, 0.0)),
    ('head', (0.0, 0.61, 0.0)),
    ('armUL', (0.25, 0.28, 0.0)),
    ('armLL', (0.25, -0.01, 0.0)),
    ('armUR', (-0.25, 0.28, 0.0)),
    ('armLR', (-0.25, -0.01, 0.0)),
    ('thighL', (0.11, -0.29, 0.0)),
    ('shinL', (0.11, -0.67, 0.0)),
    ('thighR', (-0.11, -0.29, 0.0)),
    ('shinR', (-0.11, -0.67, 0.0)),
]
BONE_INDEX = {name: i for i, (name, _) in enumerate(BONES)}
PELVIS, TORSO, HEAD, ARM_UL, ARM_LL, ARM_UR, ARM_LR, THIGH_L, SHIN_L, THIGH_R, SHIN_R = range(11)

W = 1024
H = 1024

# Atlas regions in pixels: (x0, y0, x1, y1), y measured from the top.
# Atlas regions in pixels: (x0, y0, x1, y1), y measured from the top.
# Every rectangle is disjoint: an overlap paints one material over another.
REGIONS = {
    'face': (0, 0, 512, 512),
    'skin': (512, 0, 768, 256),
    'nose': (768, 0, 896, 128),
    'lips': (896, 0, 1024, 128),
    'eyes': (768, 128, 896, 256),
    'brow': (896, 128, 1024, 256),
    'hair2': (512, 256, 768, 384),
    'dark': (512, 384, 640, 512),
    'metal': (640, 384, 768, 448),
    'nail': (640, 448, 704, 512),
    'shoe': (768, 256, 896, 384),
    'hoodie': (0, 512, 384, 768),
    'rib': (384, 512, 512, 768),
    'tank': (512, 512, 768, 640),
    'denim': (0, 768, 256, 1024),
    'hair': (256, 768, 768, 1024),
    'sole': (768, 768, 896, 896),
    # Phase 3 free-space regions: helmet shell paint and smoked visor glass.
    'helmet': (768, 384, 1024, 640),
    'visor': (768, 640, 1024, 768),
    'sash': (896, 256, 1024, 384),
}


def frac(v):
    return v - np.floor(v)


def uv_region(region, u, v, repeat=(1.0, 1.0)):
    """Map local (u, v) into an atlas region, wrapping by tile."""
    x0, y0, x1, y1 = REGIONS[region]
    # When repeat stays 1 the coordinate is clamped to the region instead of
    # wrapping: per-vertex wrapping mid-surface puts UV seams across triangles.
    uu = frac(u) if repeat[0] != 1.0 else min(0.9999, max(0.0, u))
    vv = frac(v) if repeat[1] != 1.0 else min(0.9999, max(0.0, v))
    return ((x0 + uu * (x1 - x0)) / W, (y0 + vv * (y1 - y0)) / H)


def uv_pixel(region, u, v):
    """Map local (u, v) clamped inside an atlas region (no wrapping)."""
    x0, y0, x1, y1 = REGIONS[region]
    u = min(1.0, max(0.0, u))
    v = min(1.0, max(0.0, v))
    return ((x0 + u * (x1 - x0)) / W, (y0 + v * (y1 - y0)) / H)


def smoothstep(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3.0 - 2.0 * t)


def blend(*pairs):
    """Normalise a list of (bone, weight) pairs."""
    out = {}
    for b, w in pairs:
        if w > 0:
            out[b] = out.get(b, 0.0) + w
    total = sum(out.values()) or 1.0
    return [(b, w / total) for b, w in out.items()]


class Mesh:
    def __init__(self):
        self.pos = []
        self.uv = []
        self.joints = []
        self.weights = []
        self.faces = []
        self.glass_faces = []
        self.components = []
        # Phase 3 helper-bone tags: (vertex_start, vertex_end, helper_name, weight)
        self.tags = []
        # Phase 6 blended helper ramps: (start, end, helper, weight_start, weight_end)
        self.ramps = []
        # Phase 4 smooth wrist spans: (vertex_start, vertex_end, 'L'|'R') for hands
        # whose root/palm should blend from the forearm into the wrist helper.
        self.wrist_spans = []

    def tag(self, v0, v1, helper, weight=1.0):
        self.tags.append((int(v0), int(v1), helper, float(weight)))

    def ramp(self, v0, v1, helper, w0, w1):
        self.ramps.append((int(v0), int(v1), helper, float(w0), float(w1)))

    def add_vert(self, p, uv, w):
        self.pos.append((float(p[0]), float(p[1]), float(p[2])))
        self.uv.append((float(uv[0]), float(uv[1])))
        if isinstance(w, int):
            w = [(w, 1.0)]
        elif isinstance(w, tuple) and len(w) == 2 and isinstance(w[0], int):
            w = [w]
        pairs = blend(*w)
        pairs = sorted(pairs, key=lambda x: -x[1])[:4]
        j = [0, 0, 0, 0]
        wt = [0.0, 0.0, 0.0, 0.0]
        for i, (b, val) in enumerate(pairs):
            j[i] = b
            wt[i] = val
        total = sum(wt) or 1.0
        wt = [v / total for v in wt]
        self.joints.append(j)
        self.weights.append(wt)
        return len(self.pos) - 1

    def add_face(self, a, b, c, glass=False):
        if a == b or b == c or a == c:
            return
        (self.glass_faces if glass else self.faces).append((a, b, c))

    def add_quad(self, a, b, c, d, glass=False):
        self.add_face(a, b, c, glass)
        self.add_face(a, c, d, glass)

    def bounds(self):
        p = np.array(self.pos)
        return p.min(axis=0), p.max(axis=0)

    def finalize(self):
        pos = np.array(self.pos, dtype=np.float32)
        all_faces = self.faces + self.glass_faces
        normals = np.zeros_like(pos)
        for a, b, c in all_faces:
            pa, pb, pc = pos[a], pos[b], pos[c]
            n = np.cross(pb - pa, pc - pa)
            normals[a] += n
            normals[b] += n
            normals[c] += n
        lens = np.linalg.norm(normals, axis=1, keepdims=True)
        lens[lens < 1e-12] = 1.0
        normals = normals / lens
        return pos, normals


# ------------------------------------------------------------------ primitives

def loft_y(mesh, rings, seg, uvf, weights, cap_bottom=True, cap_top=True, phase=0.0, superellipse=1.0):
    """Rings sorted bottom -> top. Ring: dict(y, cx, cz, rx, rz, w, uv_row)."""
    idx = []
    for ring in rings:
        w = ring.get('w', weights)
        row = ring.get('uv_row', 0.0)
        ids = []
        for i in range(seg):
            a = phase + (i / seg) * np.pi * 2.0
            sa, ca = np.sin(a), np.cos(a)
            if superellipse != 1.0:
                sa = np.sign(sa) * abs(sa) ** superellipse
                ca = np.sign(ca) * abs(ca) ** superellipse
            x = ring.get('cx', 0.0) + ring['rx'] * sa
            z = ring.get('cz', 0.0) + ring['rz'] * ca
            u = i / seg
            uv = uvf(u, row, ring, i)
            rw = ring.get('wfn')(x, z, a) if callable(ring.get('wfn')) else w
            ids.append(mesh.add_vert((x, ring['y'], z), uv, rw))
        idx.append(ids)
    for j in range(len(idx) - 1):
        lo, hi = idx[j], idx[j + 1]
        for i in range(seg):
            k = (i + 1) % seg
            mesh.add_quad(lo[i], lo[k], hi[k], hi[i])
    if cap_bottom:
        r = rings[0]
        cw = r.get('w', weights)
        c = mesh.add_vert((r.get('cx', 0.0), r['y'], r.get('cz', 0.0)), uvf(0.5, r.get('uv_row', 0.0), r, 0), cw)
        for i in range(seg):
            k = (i + 1) % seg
            mesh.add_face(c, idx[0][k], idx[0][i])
    if cap_top:
        r = rings[-1]
        cw = r.get('w', weights)
        c = mesh.add_vert((r.get('cx', 0.0), r['y'], r.get('cz', 0.0)), uvf(0.5, r.get('uv_row', 0.0), r, 0), cw)
        for i in range(seg):
            k = (i + 1) % seg
            mesh.add_face(c, idx[-1][i], idx[-1][k])
    return idx


def loft_z(mesh, sections, seg, uvf, weights, round_exp=0.62, cap_start=True, cap_end=True):
    """Sections sorted heel (-z) -> toe (+z): dict(z, cx, cy, rx, ry, w)."""
    idx = []
    for s in sections:
        w = s.get('w', weights)
        row = s.get('uv_row', 0.0)
        ids = []
        for i in range(seg):
            a = (i / seg) * np.pi * 2.0
            ca, sa = np.cos(a), np.sin(a)
            x = s.get('cx', 0.0) + np.sign(ca) * abs(ca) ** round_exp * s['rx']
            y = s.get('cy', 0.0) + np.sign(sa) * abs(sa) ** round_exp * s['ry']
            uv = uvf(i / seg, row, s, i)
            ids.append(mesh.add_vert((x, y, s['z']), uv, w))
        idx.append(ids)
    for j in range(len(idx) - 1):
        lo, hi = idx[j], idx[j + 1]
        for i in range(seg):
            k = (i + 1) % seg
            mesh.add_quad(lo[i], lo[k], hi[k], hi[i])
    if cap_start:
        s = sections[0]
        c = mesh.add_vert((s.get('cx', 0.0), s.get('cy', 0.0), s['z']), uvf(0.5, s.get('uv_row', 0.0), s, 0), s.get('w', weights))
        for i in range(seg):
            k = (i + 1) % seg
            mesh.add_face(c, idx[0][i], idx[0][k])
    if cap_end:
        s = sections[-1]
        c = mesh.add_vert((s.get('cx', 0.0), s.get('cy', 0.0), s['z']), uvf(0.5, s.get('uv_row', 0.0), s, 0), s.get('w', weights))
        for i in range(seg):
            k = (i + 1) % seg
            mesh.add_face(c, idx[-1][k], idx[-1][i])
    return idx


def tube_path(mesh, centers, half_w, half_t, seg, uvf, weights, outward=None, closed=False,
              cap_start=True, cap_end=True, glass=False):
    """A tube along a 3D polyline. half_w is along B, half_t along N (outward)."""
    pts = [np.array(c, dtype=float) for c in centers]
    n = len(pts)
    if callable(weights):
        ws = [weights(i, n) for i in range(n)]
    elif isinstance(weights, list) and weights and isinstance(weights[0], (list, tuple)) and not isinstance(weights[0], int):
        ws = weights
    else:
        ws = [weights] * n
    idx = []
    for j in range(n):
        if closed:
            t = pts[(j + 1) % n] - pts[(j - 1) % n]
        elif j == 0:
            t = pts[1] - pts[0]
        elif j == n - 1:
            t = pts[-1] - pts[-2]
        else:
            t = pts[j + 1] - pts[j - 1]
        ln = np.linalg.norm(t)
        t = t / ln if ln > 1e-9 else np.array([0.0, 1.0, 0.0])
        if outward is not None:
            if callable(outward):
                o = outward(j, n, pts[j])
            elif isinstance(outward, list):
                o = outward[j]
            else:
                o = outward
            o = np.array(o, dtype=float)
        else:
            o = pts[j].copy()
            if np.linalg.norm(o) < 1e-6:
                o = np.array([0.0, 0.0, 1.0])
        o = o - np.dot(o, t) * t
        lo = np.linalg.norm(o)
        if lo < 1e-6:
            o = np.array([0.0, 0.0, 1.0]) if abs(t[2]) < 0.9 else np.array([1.0, 0.0, 0.0])
            o = o - np.dot(o, t) * t
            lo = np.linalg.norm(o)
        nrm = o / lo
        bi = np.cross(t, nrm)
        bl = np.linalg.norm(bi)
        bi = bi / bl if bl > 1e-9 else np.array([1.0, 0.0, 0.0])
        hw = half_w[j] if isinstance(half_w, (list, tuple, np.ndarray)) else half_w
        ht = half_t[j] if isinstance(half_t, (list, tuple, np.ndarray)) else half_t
        ids = []
        for i in range(seg):
            a = (i / seg) * np.pi * 2.0
            p = pts[j] + nrm * (np.cos(a) * ht) + bi * (np.sin(a) * hw)
            uv = uvf(j / (n - 1 if n > 1 else 1), i / seg)
            ids.append(mesh.add_vert(p, uv, ws[j]))
        idx.append(ids)
    count = n if closed else n - 1
    for j in range(count):
        lo = idx[j]
        hi = idx[(j + 1) % n]
        for i in range(seg):
            k = (i + 1) % seg
            if glass:
                mesh.add_face(lo[i], lo[k], hi[k], True)
                mesh.add_face(lo[i], hi[k], hi[i], True)
            else:
                mesh.add_quad(lo[i], lo[k], hi[k], hi[i])
    if not closed:
        if cap_start:
            c = mesh.add_vert(pts[0], uvf(0.0, 0.5), ws[0])
            for i in range(seg):
                k = (i + 1) % seg
                mesh.add_face(c, idx[0][k], idx[0][i], glass)
        if cap_end:
            c = mesh.add_vert(pts[-1], uvf(1.0, 0.5), ws[-1])
            for i in range(seg):
                k = (i + 1) % seg
                mesh.add_face(c, idx[-1][i], idx[-1][k], glass)
    return idx


def ellipsoid(mesh, center, radii, uvf, weights, lat_seg=10, lon_seg=14, glass=False):
    cx, cy, cz = center
    rx, ry, rz = radii
    a0 = -np.pi / 2
    a1 = np.pi / 2
    rings = []
    for j in range(lat_seg + 1):
        lat = a0 + (a1 - a0) * (j / lat_seg)
        # avoid zero-radius poles by shrinking a little
        cl = np.cos(lat)
        y = cy + np.sin(lat) * ry
        ids = []
        for i in range(lon_seg):
            lon = (i / lon_seg) * np.pi * 2.0
            x = cx + rx * cl * np.sin(lon)
            z = cz + rz * cl * np.cos(lon)
            uv = uvf(j / lat_seg, i / lon_seg)
            ids.append(mesh.add_vert((x, y, z), uv, weights))
        rings.append(ids)
    for j in range(lat_seg):
        lo, hi = rings[j], rings[j + 1]
        for i in range(lon_seg):
            k = (i + 1) % lon_seg
            if glass:
                mesh.add_face(lo[i], lo[k], hi[k], True)
                mesh.add_face(lo[i], hi[k], hi[i], True)
            else:
                mesh.add_quad(lo[i], lo[k], hi[k], hi[i])
    return rings


# ------------------------------------------------------------------ GLB export

def export_glb(path, mesh, texture_png, normal_png, meta_path=None, extra_bones=None, emissive_png=None):
    extra_bones = list(extra_bones or [])
    all_bones = [(n, p) for n, p in BONES] + [(n, tuple(p)) for n, p in extra_bones]
    pos, normals = mesh.finalize()
    uvs = np.array(mesh.uv, dtype=np.float32)
    joints = np.array(mesh.joints, dtype=np.uint8)
    weights = np.array(mesh.weights, dtype=np.float32)
    n_verts = len(pos)
    opaque_idx = np.array([i for f in mesh.faces for i in f], dtype=np.uint32)
    glass_idx = np.array([i for f in mesh.glass_faces for i in f], dtype=np.uint32)

    chunks = []
    views = []

    def add_buffer(data, target=None):
        while len(chunks) and sum(len(c) for c in chunks) % 4:
            chunks.append(b'\x00')
        offset = sum(len(c) for c in chunks)
        raw = data.tobytes() if hasattr(data, 'tobytes') else data
        pad = (4 - (len(raw) % 4)) % 4
        chunks.append(raw + b'\x00' * pad)
        v = {'buffer': 0, 'byteOffset': offset, 'byteLength': len(raw)}
        if target is not None:
            v['target'] = target
        views.append(v)
        return len(views) - 1

    accessors = []

    def add_acc(view, component, count, typ, minv=None, maxv=None, normalized=False):
        a = {'bufferView': view, 'componentType': component, 'count': count, 'type': typ}
        if normalized:
            a['normalized'] = True
        if minv is not None:
            a['min'] = [float(x) for x in minv]
            a['max'] = [float(x) for x in maxv]
        accessors.append(a)
        return len(accessors) - 1

    v_pos = add_buffer(pos, 34962)
    v_nor = add_buffer(normals.astype(np.float32), 34962)
    v_uv = add_buffer(uvs, 34962)
    v_j = add_buffer(joints, 34962)
    v_w = add_buffer(weights, 34962)
    v_ind = add_buffer(opaque_idx, 34963)
    v_ind_g = add_buffer(glass_idx, 34963) if len(glass_idx) else None
    v_tex = add_buffer(texture_png)
    v_nrm = add_buffer(normal_png)
    v_emis = add_buffer(emissive_png) if emissive_png is not None else None

    a_pos = add_acc(v_pos, 5126, n_verts, 'VEC3', pos.min(axis=0), pos.max(axis=0))
    a_nor = add_acc(v_nor, 5126, n_verts, 'VEC3')
    a_uv = add_acc(v_uv, 5126, n_verts, 'VEC2')
    a_j = add_acc(v_j, 5121, n_verts, 'VEC4')
    a_w = add_acc(v_w, 5126, n_verts, 'VEC4')
    a_i = add_acc(v_ind, 5125, len(opaque_idx), 'SCALAR')
    a_ig = add_acc(v_ind_g, 5125, len(glass_idx), 'SCALAR') if v_ind_g is not None else None
    # Images point directly at their buffer views (not through accessors).

    # inverse bind matrices, column-major translation only
    ibms = []
    for _, (bx, by, bz) in all_bones:
        m = np.eye(4, dtype=np.float32)
        m[0, 3], m[1, 3], m[2, 3] = -bx, -by, -bz
        ibms.append(m.T.reshape(-1))
    ibms = np.array(ibms, dtype=np.float32)
    v_ibm = add_buffer(ibms)
    a_ibm = add_acc(v_ibm, 5126, len(all_bones), 'MAT4')

    root_children = [1] + [2 + i for i in range(len(all_bones))]
    nodes = [{'name': 'NoahHero', 'children': root_children}]
    nodes.append({'name': 'NoahHeroSkinned', 'mesh': 0, 'skin': 0})
    for i, (name, (bx, by, bz)) in enumerate(all_bones):
        nodes.append({'name': name, 'translation': [bx, by, bz]})

    gltf = {
        'asset': {'version': '2.0', 'generator': 'OUCH Phase 2 Python skinned-hero pipeline'},
        'scene': 0,
        'scenes': [{'name': 'NoahHeroScene', 'nodes': [0]}],
        'nodes': nodes,
        'meshes': [{
            'name': 'NoahHeroMesh',
            'primitives': [
                {
                    'attributes': {'POSITION': a_pos, 'NORMAL': a_nor, 'TEXCOORD_0': a_uv,
                                   'JOINTS_0': a_j, 'WEIGHTS_0': a_w},
                    'indices': a_i, 'material': 0,
                },
            ] + ([{
                'attributes': {'POSITION': a_pos, 'NORMAL': a_nor, 'TEXCOORD_0': a_uv,
                               'JOINTS_0': a_j, 'WEIGHTS_0': a_w},
                'indices': a_ig, 'material': 1,
            }] if a_ig is not None else []),
        }],
        'skins': [{
            'name': 'NoahHeroSkeleton',
            'joints': [2 + i for i in range(len(all_bones))],
            'skeleton': 2,
            'inverseBindMatrices': a_ibm,
        }],
        'materials': [
            {
                'name': 'NoahHeroOpaque',
                'pbrMetallicRoughness': {
                    'baseColorTexture': {'index': 0},
                    'metallicFactor': 0.0,
                    'roughnessFactor': 0.88,
                },
                'normalTexture': {'index': 1, 'scale': 1.0},
                **({'emissiveTexture': {'index': 2}, 'emissiveFactor': [1.0, 1.0, 1.0]}
                   if v_emis is not None else {}),
            },
            {
                'name': 'NoahHeroGlass',
                'pbrMetallicRoughness': {
                    'baseColorFactor': [0.86, 0.94, 0.98, 0.07],
                    'metallicFactor': 0.0,
                    'roughnessFactor': 0.05,
                },
                'alphaMode': 'BLEND',
                'doubleSided': True,
            },
        ],
        'textures': [
            {'sampler': 0, 'source': 0},
            {'sampler': 0, 'source': 1},
        ] + ([{'sampler': 0, 'source': 2}] if v_emis is not None else []),
        'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}],
        'images': [
            {'name': 'NoahHeroBaseColor', 'bufferView': v_tex, 'mimeType': 'image/png'},
            {'name': 'NoahHeroNormal', 'bufferView': v_nrm, 'mimeType': 'image/png'},
        ] + ([{'name': 'NoahHeroEmissive', 'bufferView': v_emis, 'mimeType': 'image/png'}]
             if v_emis is not None else []),
        'accessors': accessors,
        'bufferViews': views,
        'buffers': [{'byteLength': sum(len(c) for c in chunks)}],
    }

    binary = b''.join(chunks)
    # add image mime types on the texture accessors replaced above; actual image
    # entries point at the same buffer views.
    json_bytes = json.dumps(gltf, separators=(',', ':')).encode('utf-8')
    json_bytes += b' ' * ((4 - len(json_bytes) % 4) % 4)
    total = 12 + 8 + len(json_bytes) + 8 + len(binary)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, total))
        f.write(struct.pack('<I4s', len(json_bytes), b'JSON'))
        f.write(json_bytes)
        f.write(struct.pack('<I4s', len(binary), b'BIN\x00'))
        f.write(binary)

    tri_count = len(mesh.faces) + len(mesh.glass_faces)
    info = {
        'file': path,
        'bytes': total,
        'vertices': n_verts,
        'triangles': tri_count,
        'opaqueTriangles': len(mesh.faces),
        'glassTriangles': len(mesh.glass_faces),
        'bones': len(BONES),
        'helperBones': [n for n, _ in extra_bones],
        'totalJoints': len(all_bones),
        'materials': 2,
        'textures': ['1024x1024 base color PNG', '1024x1024 normal PNG'] + (['1024x1024 emissive glow PNG'] if v_emis is not None else []),
        'emissive': bool(v_emis is not None),
        'boundsMin': [float(x) for x in pos.min(axis=0)],
        'boundsMax': [float(x) for x in pos.max(axis=0)],
    }
    if meta_path:
        with open(meta_path, 'w') as f:
            json.dump(info, f, indent=2)
    return info
