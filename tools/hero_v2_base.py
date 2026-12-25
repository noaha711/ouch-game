"""Retarget the CC0 Quaternius male base onto OUCH's 11-body physics rig.

The Quaternius mesh is a continuous anatomical body in T-pose with a 65-joint
rig.  OUCH uses 11 flat bones whose origins are the centres of the Rapier
bodies.  We remap the source joint weights to those 11 bones and move the
geometry into OUCH's rest pose with a per-joint affine retarget.
"""
import json
import os
import numpy as np

from hero_mesh import (
    Mesh, BONES, BONE_INDEX, PELVIS, TORSO, HEAD,
    ARM_UL, ARM_LL, ARM_UR, ARM_LR, THIGH_L, SHIN_L, THIGH_R, SHIN_R,
    blend,
)

HERE = os.path.dirname(os.path.abspath(__file__))
QDIR = os.path.join(HERE, 'assets', 'quaternius')
QGLTF = os.path.join(QDIR, 'Superhero_Male_FullBody.gltf')

# Source joint -> target OUCH bone.
BONE_MAP = {
    'root': PELVIS, 'pelvis': PELVIS,
    'spine_01': TORSO, 'spine_02': TORSO, 'spine_03': TORSO,
    'neck_01': TORSO, 'Head': HEAD,
    'clavicle_l': TORSO, 'upperarm_l': ARM_UL, 'lowerarm_l': ARM_LL,
    'hand_l': ARM_LL,
    'clavicle_r': TORSO, 'upperarm_r': ARM_UR, 'lowerarm_r': ARM_LR,
    'hand_r': ARM_LR,
    'thigh_l': THIGH_L, 'calf_l': SHIN_L, 'foot_l': SHIN_L,
    'ball_l': SHIN_L, 'ball_leaf_l': SHIN_L,
    'thigh_r': THIGH_R, 'calf_r': SHIN_R, 'foot_r': SHIN_R,
    'ball_r': SHIN_R, 'ball_leaf_r': SHIN_R,
}
for side, bone in (('l', ARM_LL), ('r', ARM_LR)):
    for finger in ('index', 'middle', 'pinky', 'ring', 'thumb'):
        for n in ('01', '02', '03', '04_leaf'):
            BONE_MAP[f'{finger}_{n}_{side}'] = bone

# Target joint positions in OUCH rest space (the visible geometry rest pose).
TARGET_POS = {
    'root': (0.0, 0.0, 0.0),
    'pelvis': (0.0, 0.0, 0.0),
    'spine_01': (0.0, 0.12, 0.0),
    'spine_02': (0.0, 0.28, 0.0),
    'spine_03': (0.0, 0.40, 0.0),
    'neck_01': (0.0, 0.48, 0.0),
    'Head': (0.0, 0.53, 0.0),
    'clavicle_l': (0.07, 0.43, 0.01),
    'upperarm_l': (0.19, 0.43, 0.0),
    'lowerarm_l': (0.25, 0.13, 0.0),
    'hand_l': (0.25, -0.15, 0.0),
    'clavicle_r': (-0.07, 0.43, 0.01),
    'upperarm_r': (-0.19, 0.43, 0.0),
    'lowerarm_r': (-0.25, 0.13, 0.0),
    'hand_r': (-0.25, -0.15, 0.0),
    'thigh_l': (0.11, -0.10, 0.0),
    'calf_l': (0.11, -0.48, 0.0),
    'foot_l': (0.11, -0.86, 0.0),
    'ball_l': (0.11, -0.925, 0.11),
    'ball_leaf_l': (0.11, -0.945, 0.17),
    'thigh_r': (-0.11, -0.10, 0.0),
    'calf_r': (-0.11, -0.48, 0.0),
    'foot_r': (-0.11, -0.86, 0.0),
    'ball_r': (-0.11, -0.925, 0.11),
    'ball_leaf_r': (-0.11, -0.945, 0.17),
}

# World rotation applied to the T-pose arm geometry so the arms hang down.
def rot_z(deg):
    a = np.radians(deg)
    c, s = np.cos(a), np.sin(a)
    return np.array([[c, -s, 0.0], [s, c, 0.0], [0.0, 0.0, 1.0]])


ARM_ROT = {'l': rot_z(-90.0), 'r': rot_z(90.0)}
IDENT = np.eye(3)

# Per-region uniform scale of geometry around each source joint.
SCALE = {
    'torso': 0.95, 'head': 1.15, 'arm': 0.92, 'hand': 0.85,
    'leg': 0.95, 'foot': 0.90,
}


def _trs(n):
    m = np.eye(4)
    if 'matrix' in n:
        return np.array(n['matrix'], dtype=float).reshape(4, 4).T
    t = np.array(n.get('translation', [0, 0, 0]), dtype=float)
    r = np.array(n.get('rotation', [0, 0, 0, 1]), dtype=float)
    s = np.array(n.get('scale', [1, 1, 1]), dtype=float)
    x, y, z, w = r
    R = np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ])
    m[:3, :3] = R * s
    m[:3, 3] = t
    return m


def _accessor(g, buf, idx):
    a = g['accessors'][idx]
    v = g['bufferViews'][a['bufferView']]
    comps = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
    dt = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16,
          5125: np.uint32, 5126: np.float32}[a['componentType']]
    off = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    stride = v.get('byteStride', comps * np.dtype(dt).itemsize)
    raw = np.frombuffer(buf, dtype=np.uint8, count=a['count'] * stride, offset=off)
    if stride == comps * np.dtype(dt).itemsize:
        return raw.view(dt).reshape(a['count'], comps)
    return np.stack([raw[i * stride:i * stride + comps * np.dtype(dt).itemsize].view(dt)
                     for i in range(a['count'])])


def _primitive(g, buf, prim):
    pos = _accessor(g, buf, prim['attributes']['POSITION']).astype(float)
    uv = _accessor(g, buf, prim['attributes']['TEXCOORD_0']).astype(float)
    joints = _accessor(g, buf, prim['attributes']['JOINTS_0']).astype(int)
    weights = _accessor(g, buf, prim['attributes']['WEIGHTS_0']).astype(float)
    if 'indices' in prim:
        idx = _accessor(g, buf, prim['indices']).astype(int).reshape(-1)
    else:
        idx = np.arange(len(pos), dtype=int)
    faces = idx.reshape(-1, 3)
    return {'pos': pos, 'uv': uv, 'joints': joints, 'weights': weights, 'faces': faces}


def load_quaternius():
    g = json.load(open(QGLTF))
    buf = open(os.path.join(QDIR, g['buffers'][0]['uri']), 'rb').read()
    parent = {}
    for i, n in enumerate(g['nodes']):
        for c in n.get('children', []):
            parent[c] = i

    def world(i):
        m = _trs(g['nodes'][i])
        if i in parent:
            m = world(parent[i]) @ m
        return m

    skin = g['skins'][0]
    joint_nodes = skin['joints']
    names = [g['nodes'][i].get('name') for i in joint_nodes]
    jpos = np.array([world(i)[:3, 3] for i in joint_nodes])
    parts = {
        'brows': _primitive(g, buf, g['meshes'][0]['primitives'][0]),
        'eyes': _primitive(g, buf, g['meshes'][1]['primitives'][0]),
        'body': _primitive(g, buf, g['meshes'][2]['primitives'][0]),
    }
    return {'names': names, 'jpos': jpos, 'parts': parts, 'gltf': g}


def _joint_rule(name, jpos, names):
    """Return (target_pos, rotation, scale, target_bone) for a source joint."""
    idx = names.index(name)
    p = jpos[idx]
    bone = BONE_MAP[name]
    if name in TARGET_POS:
        P = np.array(TARGET_POS[name], dtype=float)
    elif name.endswith('_l') or name.endswith('_r'):
        side = name[-1]
        if name.split('_')[0] in ('index', 'middle', 'pinky', 'ring', 'thumb'):
            hand = f'hand_{side}'
            ph = jpos[names.index(hand)]
            P = np.array(TARGET_POS[hand]) + ARM_ROT[side] @ (SCALE['hand'] * (p - ph))
        else:
            raise KeyError(name)
    else:
        raise KeyError(name)

    if name.startswith(('clavicle', 'upperarm', 'lowerarm', 'hand', 'index', 'middle', 'pinky', 'ring', 'thumb')):
        side = name[-1]
        C = ARM_ROT[side]
        if name.startswith(('index', 'middle', 'pinky', 'ring', 'thumb')):
            s = SCALE['hand']
        else:
            s = SCALE['arm']
    elif name.startswith(('thigh', 'calf')):
        C, s = IDENT, SCALE['leg']
    elif name.startswith(('foot', 'ball')):
        C, s = IDENT, SCALE['foot']
    elif name in ('Head',):
        C, s = IDENT, SCALE['head']
    else:
        C, s = IDENT, SCALE['torso']
    return P, C, s, bone


def _quat_from_matrix(R):
    # Rotation matrix -> quaternion (x, y, z, w).
    t = R[0, 0] + R[1, 1] + R[2, 2]
    if t > 0:
        s = np.sqrt(t + 1.0) * 2.0
        return np.array([(R[2, 1] - R[1, 2]) / s, (R[0, 2] - R[2, 0]) / s,
                         (R[1, 0] - R[0, 1]) / s, 0.25 * s])
    if R[0, 0] > R[1, 1] and R[0, 0] > R[2, 2]:
        s = np.sqrt(1.0 + R[0, 0] - R[1, 1] - R[2, 2]) * 2.0
        return np.array([0.25 * s, (R[0, 1] + R[1, 0]) / s,
                         (R[0, 2] + R[2, 0]) / s, (R[2, 1] - R[1, 2]) / s])
    if R[1, 1] > R[2, 2]:
        s = np.sqrt(1.0 + R[1, 1] - R[0, 0] - R[2, 2]) * 2.0
        return np.array([(R[0, 1] + R[1, 0]) / s, 0.25 * s,
                         (R[1, 2] + R[2, 1]) / s, (R[0, 2] - R[2, 0]) / s])
    s = np.sqrt(1.0 + R[2, 2] - R[0, 0] - R[1, 1]) * 2.0
    return np.array([(R[0, 2] + R[2, 0]) / s, (R[1, 2] + R[2, 1]) / s,
                     0.25 * s, (R[1, 0] - R[0, 1]) / s])


def _quat_rotate(q, v):
    x, y, z, w = q
    u = np.array([x, y, z])
    return v + 2.0 * np.cross(u, np.cross(u, v) + w * v)


def retarget_part(part, q, uv_scale=1.0, uv_map=None):
    names, jpos = q['names'], q['jpos']
    rules = [_joint_rule(n, jpos, names) for n in names]
    quats = [_quat_from_matrix(C) for _, C, _, _ in rules]
    pos = part['pos']
    joints = part['joints']
    weights = part['weights']
    out_pos = np.zeros_like(pos)
    out_w = []
    for vi in range(len(pos)):
        p = pos[vi]
        wsum = 0.0
        P_blend = np.zeros(3)
        p_blend = np.zeros(3)
        s_blend = 0.0
        q_blend = np.zeros(4)
        q_ref = None
        bone_w = {}
        for k in range(4):
            w = weights[vi, k]
            if w <= 1e-6:
                continue
            ji = joints[vi, k]
            P, C, s, bone = rules[ji]
            P_blend += w * P
            p_blend += w * jpos[ji]
            s_blend += w * s
            qq = quats[ji].copy()
            if q_ref is None:
                q_ref = qq
            elif np.dot(qq, q_ref) < 0:
                qq = -qq
            q_blend += w * qq
            wsum += w
            bone_w[bone] = bone_w.get(bone, 0.0) + w
        if wsum > 0:
            P_blend /= wsum
            p_blend /= wsum
            s_blend /= wsum
            qn = np.linalg.norm(q_blend)
            q_blend = q_blend / qn if qn > 1e-9 else np.array([0.0, 0.0, 0.0, 1.0])
        else:
            q_blend = np.array([0.0, 0.0, 0.0, 1.0])
        out_pos[vi] = P_blend + _quat_rotate(q_blend, s_blend * (p - p_blend))
        pairs = sorted(bone_w.items(), key=lambda x: -x[1])[:4]
        tot = sum(v for _, v in pairs) or 1.0
        out_w.append([(b, v / tot) for b, v in pairs])
    if uv_map is not None:
        uv = np.array([uv_map(float(u), float(v)) for u, v in part['uv']], dtype=float)
    else:
        uv = part['uv'] * uv_scale
    return {'pos': out_pos, 'uv': uv, 'weights': out_w, 'faces': part['faces']}



def component_labels(part):
    """Label the Quaternius body's overlapping shells.

    The base is a modular mesh: torso, head, neck, arms, hands, legs and feet
    are separate closed shells that overlap in the T-pose.  Knowing which shell
    a face belongs to lets each character keep only the visible skin and hide
    the rest under clothing.
    """
    pos = part['pos']
    faces = part['faces']
    names = part.get('names')
    n = len(pos)
    parent = list(range(n))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    def union(a, b):
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[rb] = ra

    for f in faces:
        union(f[0], f[1])
        union(f[1], f[2])
    groups = {}
    for i in range(n):
        groups.setdefault(find(i), []).append(i)
    labels = ['other'] * n
    meta = []
    for root, idx in groups.items():
        idx = np.array(idx)
        p = pos[idx]
        size = len(idx)
        cx = float(p[:, 0].mean())
        side = 'l' if cx >= 0 else 'r'
        if size == 771:
            lab = 'torso'
        elif size == 752:
            lab = 'head'
        elif size == 235:
            lab = 'head_side'
        elif size == 72:
            lab = 'nose'
        elif size == 310:
            lab = 'neck'
        elif size == 354:
            lab = 'arm_' + side
        elif size in (641, 388, 16):
            lab = 'hand_' + side
        elif size == 632:
            lab = 'leg_' + side
        elif size in (267, 123):
            lab = 'foot_' + side
        else:
            lab = 'other'
        for i in idx:
            labels[i] = lab
        meta.append({'label': lab, 'size': size, 'boundsMin': p.min(0).tolist(), 'boundsMax': p.max(0).tolist()})
    return labels, meta


def add_retargeted(mesh, part, q, uv_scale=1.0, face_filter=None, deform=None, keep=None, labels=None, uv_map=None):
    """Add a retargeted Quaternius part to a Mesh.  Returns vertex index map."""
    rt = retarget_part(part, q, uv_scale, uv_map=uv_map)
    pos = rt['pos']
    if deform is not None:
        pos = deform(pos, rt['weights'])
    vmap = {}
    for vi in range(len(pos)):
        vmap[vi] = mesh.add_vert(pos[vi], rt['uv'][vi], rt['weights'][vi])
    for f in rt['faces']:
        if keep is not None and labels is not None:
            if not all(labels[i] in keep for i in f):
                continue
        if face_filter is not None and not face_filter(f, pos, rt['weights']):
            continue
        mesh.add_face(vmap[f[0]], vmap[f[1]], vmap[f[2]])
    return vmap, rt


def weight_of(wlist, bone):
    return sum(w for b, w in wlist if b == bone)


def region_scale_deform(cfg):
    """Character body proportion pass applied after retargeting.

    cfg keys: torso_xz, arm_xz, leg_xz, hand_xz, head_x, head_z, jaw, cheek,
    nose, mouth_sneer, brow_tilt.
    """
    def fn(pos, wl):
        out = pos.copy()
        for i, p in enumerate(pos):
            w = wl[i]
            x, y, z = p
            wt = weight_of(w, TORSO)
            wp = weight_of(w, PELVIS)
            wh = weight_of(w, HEAD)
            wau = weight_of(w, ARM_UL) + weight_of(w, ARM_UR)
            wal = weight_of(w, ARM_LL) + weight_of(w, ARM_LR)
            wth = weight_of(w, THIGH_L) + weight_of(w, THIGH_R)
            wsh = weight_of(w, SHIN_L) + weight_of(w, SHIN_R)
            # Torso / pelvis cross-section.
            if wt + wp > 0.01:
                s = cfg.get('torso_xz', 1.0)
                out[i, 0] *= s
                out[i, 2] *= s
            # Arms cross-section around the arm centre line.
            if wau + wal > 0.01:
                s = cfg.get('arm_xz', 1.0)
                side = 1.0 if x >= 0 else -1.0
                cx = side * 0.22
                out[i, 0] = cx + (x - cx) * s
                out[i, 2] *= s
            # Legs cross-section around each leg centre.
            if wth + wsh > 0.01:
                s = cfg.get('leg_xz', 1.0)
                side = 1.0 if x >= 0 else -1.0
                cx = side * 0.11
                out[i, 0] = cx + (x - cx) * s
                out[i, 2] *= s
            # Head shaping.
            if wh > 0.05:
                hx = cfg.get('head_x', 1.0)
                hz = cfg.get('head_z', 1.0)
                out[i, 0] = x * hx
                out[i, 2] = z * hz
                # Jaw taper below the cheeks.
                jaw = cfg.get('jaw', 1.0)
                if y < 0.615:
                    t = min(1.0, (0.615 - y) / 0.07)
                    out[i, 0] *= 1.0 - (1.0 - jaw) * t
                # Cheek fullness around y 0.61-0.66, front.
                cheek = cfg.get('cheek', 0.0)
                if cheek:
                    g = np.exp(-((y - 0.635) / 0.028) ** 2) * max(0.0, min(1.0, (z - 0.02) / 0.06))
                    out[i, 0] *= 1.0 + cheek * g
                    out[i, 2] += cheek * 0.012 * g
                # Nose scale around the nose tip.
                nose = cfg.get('nose', 1.0)
                if nose != 1.0:
                    g = np.exp(-((y - 0.635) / 0.03) ** 2 - (x / 0.025) ** 2) * max(0.0, min(1.0, (z - 0.06) / 0.04))
                    out[i, 2] = z + (z - 0.09) * (nose - 1.0) * g
                    out[i, 0] = x + x * (nose - 1.0) * 0.5 * g
                # Mouth sneer: lift one corner, drop the other.
                sneer = cfg.get('mouth_sneer', 0.0)
                if sneer:
                    g = np.exp(-((y - 0.585) / 0.018) ** 2 - (z - 0.085) ** 2 / 0.0012) * min(1.0, abs(x) / 0.03)
                    if abs(x) > 0.004:
                        out[i, 1] += sneer * g * (0.012 if x > 0 else -0.008)
                        out[i, 2] += sneer * g * 0.004
                # Open the eyelids wider around the eyes.
                eo = cfg.get('eye_open', 0.0)
                if eo:
                    for side in (1.0, -1.0):
                        cx = side * 0.031 * hx
                        dxn = (out[i, 0] - cx) / 0.017
                        dyn = (y - 0.634) / 0.013
                        if dxn * dxn + dyn * dyn < 3.2 and z > 0.080:
                            g = np.exp(-(dxn * dxn + dyn * dyn)) * min(1.0, (z - 0.080) / 0.030)
                            out[i, 1] += eo * np.sign(y - 0.634) * g
                # Friendly smile: lift both mouth corners.
                smile = cfg.get('mouth_smile', 0.0)
                if smile:
                    g = np.exp(-((y - 0.585) / 0.018) ** 2 - (z - 0.085) ** 2 / 0.0012) * min(1.0, abs(x) / 0.03)
                    if abs(x) > 0.004:
                        out[i, 1] += smile * g
                        out[i, 2] += smile * g * 0.35
        return out
    return fn


def head_only_deform(cfg):
    """Deform eyes/brows with the same head scale/offset as the body head."""
    def fn(pos, wl):
        out = pos.copy()
        hx = cfg.get('head_x', 1.0)
        hz = cfg.get('head_z', 1.0)
        out[:, 0] *= hx
        out[:, 2] *= hz
        # Brows: tilt, raise/lower and thin the heavy base brows.
        tilt = cfg.get('brow_tilt', 0.0)
        lift = cfg.get('brow_lift', 0.0)
        sy = cfg.get('brow_scale_y', 1.0)
        inner = cfg.get('brow_inner', 0.0)
        if tilt or lift or sy != 1.0 or inner:
            sx = cfg.get('brow_scale_x', 1.0)
            for i, p in enumerate(out):
                x, y, z = p
                if sx != 1.0:
                    cx = (0.031 if x >= 0 else -0.031) * hx
                    out[i, 0] = cx + (x - cx) * sx
                y2 = 0.665 + (y - 0.665) * sy
                out[i, 1] = y2 + lift + tilt * (abs(x) / 0.045) + inner * np.exp(-(x / 0.022) ** 2)
                out[i, 2] += 0.017  # keep the brow geometry proud of the forehead after head_z scaling
                if y < 0.665:
                    out[i, 2] -= 0.016  # sink the thin lower brow strip behind the forehead
        return out
    return fn


def eye_deform(cfg):
    def fn(pos, wl):
        out = pos.copy()
        hx = cfg.get('head_x', 1.0)
        hz = cfg.get('head_z', 1.0)
        es = cfg.get('eye_scale', 1.0)
        ey = cfg.get('eye_y', 0.0)
        out[:, 0] *= hx
        out[:, 2] *= hz
        if es != 1.0 or ey != 0.0:
            for i, p in enumerate(out):
                side = 1.0 if p[0] >= 0 else -1.0
                cx = side * 0.031 * hx
                out[i, 0] = cx + (p[0] - cx) * es
                out[i, 1] = 0.634 + (p[1] - 0.634) * es + ey
                out[i, 2] = 0.100 + (p[2] - 0.100) * es
        return out
    return fn
