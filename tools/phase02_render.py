"""Phase 02 inspection renderer: software-renders a skinned hero GLB.

Pure Python + NumPy + Pillow (no Blender).  Parses the OUCH hero GLB, applies
the skin (bind pose or a small test pose) and rasterises it with a z-buffer,
warm key light and cool fill light.  Used only to inspect the art; it is not
part of the game build.

Usage:
  python3 tools/phase02_render.py --glb public/models/viper-vale-hero.glb \
      --out files/phase02/after --view full --turn 0,90,180,270
"""
import argparse
import json
import math
import os
import struct
import numpy as np
from PIL import Image

COMP = {5120: 'i1', 5121: 'u1', 5122: 'i2', 5123: 'u2', 5125: 'u4', 5126: 'f4'}
NCOMP = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def load_glb(path):
    data = open(path, 'rb').read()
    if data[:4] != b'glTF':
        raise ValueError('not a GLB')
    off = 12
    jl, _ = struct.unpack_from('<I4s', data, off); off += 8
    gltf = json.loads(data[off:off + jl]); off += jl
    bl, _ = struct.unpack_from('<I4s', data, off); off += 8
    binc = data[off:off + bl]
    return gltf, binc


def accessor(gltf, binc, idx):
    a = gltf['accessors'][idx]
    bv = gltf['bufferViews'][a['bufferView']]
    dt = np.dtype('<' + COMP[a['componentType']])
    n = NCOMP[a['type']]
    start = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    arr = np.frombuffer(binc, dtype=dt, count=a['count'] * n, offset=start)
    if n > 1:
        arr = arr.reshape(a['count'], n)
    arr = arr.astype(np.float64)
    if a.get('normalized'):
        arr = arr / (255.0 if COMP[a['componentType']] == 'u1' else 1.0)
    return arr


def load_image(gltf, binc, image_idx):
    img = gltf['images'][image_idx]
    bv = gltf['bufferViews'][img['bufferView']]
    start = bv.get('byteOffset', 0)
    raw = binc[start:start + bv['byteLength']]
    from io import BytesIO
    return np.asarray(Image.open(BytesIO(raw)).convert('RGB'), dtype=np.float32) / 255.0


class Hero:
    def __init__(self, path):
        self.path = path
        self.gltf, self.binc = load_glb(path)
        prim = self.gltf['meshes'][0]['primitives'][0]
        at = prim['attributes']
        self.pos = accessor(self.gltf, self.binc, at['POSITION'])
        self.nrm = accessor(self.gltf, self.binc, at['NORMAL'])
        self.uv = accessor(self.gltf, self.binc, at['TEXCOORD_0'])
        self.joints = accessor(self.gltf, self.binc, at['JOINTS_0']).astype(np.int32)
        self.weights = accessor(self.gltf, self.binc, at['WEIGHTS_0'])
        self.idx = accessor(self.gltf, self.binc, prim['indices']).astype(np.int64).reshape(-1, 3)
        self.skin = self.gltf['skins'][0]
        self.bone_names = []
        self.bone_pos = []
        for jn in self.skin['joints']:
            node = self.gltf['nodes'][jn]
            self.bone_names.append(node.get('name', ''))
            self.bone_pos.append(node.get('translation', [0, 0, 0]))
        self.bone_pos = np.array(self.bone_pos, dtype=np.float64)
        self.bone_index = {n: i for i, n in enumerate(self.bone_names)}
        mat = self.gltf['materials'][prim.get('material', 0)]
        tex_idx = mat['pbrMetallicRoughness']['baseColorTexture']['index']
        img_idx = self.gltf['textures'][tex_idx]['source']
        self.tex = load_image(self.gltf, self.binc, img_idx)
        self.th, self.tw = self.tex.shape[:2]
        self.triangles = len(self.idx)
        self.vertices = len(self.pos)
        self.weights_sum = self.weights.sum(axis=1)

    # ------------------------------------------------------------- posing
    _PARENT = {
        'torso': 'pelvis', 'head': 'torso',
        'armUL': 'torso', 'armLL': 'armUL', 'armUR': 'torso', 'armLR': 'armUR',
        'thighL': 'pelvis', 'shinL': 'thighL', 'thighR': 'pelvis', 'shinR': 'thighR',
        'footL': 'shinL', 'footR': 'shinR',
        'wristL': 'armLL', 'wristR': 'armLR',
        'indexL': 'wristL', 'middleL': 'wristL', 'ringL': 'wristL', 'littleL': 'wristL', 'thumbL': 'wristL',
        'indexR': 'wristR', 'middleR': 'wristR', 'ringR': 'wristR', 'littleR': 'wristR', 'thumbR': 'wristR',
    }

    def pose_deltas(self, pose):
        """pose: {bone: (rx, ry, rz) degrees} around each bone's bind origin."""
        def rot(rx, ry, rz):
            rx, ry, rz = [math.radians(v) for v in (rx, ry, rz)]
            cx, sx = math.cos(rx), math.sin(rx)
            cy, sy = math.cos(ry), math.sin(ry)
            cz, sz = math.cos(rz), math.sin(rz)
            Rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
            Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
            Rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
            return Rz @ Ry @ Rx

        if pose and isinstance(next(iter(pose.values())), dict):
            # bind-space deformation matrices (e.g. from solvePose in Node)
            D = []
            for n in self.bone_names:
                v = pose.get(n)
                if v:
                    M = np.eye(4)
                    M[:3, :] = np.array(v['m'], dtype=np.float64).reshape(4, 4)[:3, :]
                    D.append(M)
                else:
                    D.append(np.eye(4))
            return D

        memo = {}

        def delta(name, stack=()):
            if name in memo:
                return memo[name]
            if name in stack or name not in self.bone_index:
                return np.eye(4)
            D = np.eye(4)
            parent = self._PARENT.get(name)
            if parent:
                D = delta(parent, stack + (name,))
            if name in pose:
                p = self.bone_pos[self.bone_index[name]]
                R = rot(*pose[name])
                M = np.eye(4)
                M[:3, :3] = R
                M[:3, 3] = p - R @ p
                D = D @ M
            memo[name] = D
            return D

        D = [delta(n) for n in self.bone_names]
        return D

    def skinned(self, pose=None):
        """Return deformed world positions and normals."""
        if not pose:
            return self.pos.copy(), self.nrm.copy()
        D = self.pose_deltas(pose)
        # For each vertex: sum_j w_j * (D_j p)
        out = np.zeros_like(self.pos)
        nout = np.zeros_like(self.nrm)
        for k in range(4):
            for j in range(len(self.bone_names)):
                pass
        # vectorised over the four weight slots
        for k in range(4):
            js = self.joints[:, k]
            ws = self.weights[:, k]
            for j in np.unique(js):
                if ws[js == j].sum() <= 0:
                    continue
                M = D[j]
                m = js == j
                out[m] += ws[m, None] * (self.pos[m] @ M[:3, :3].T + M[:3, 3])
                nout[m] += ws[m, None] * (self.nrm[m] @ M[:3, :3].T)
        ln = np.linalg.norm(nout, axis=1, keepdims=True)
        ln[ln < 1e-9] = 1.0
        return out, nout / ln

    # ----------------------------------------------------------- raster
    def render(self, out_path, turn=0.0, view='full', pose=None, W=720, H=900,
               light='neutral', bg=(0.085, 0.09, 0.11), ss=2):
        pos, nrm = self.skinned(pose)
        # turn the model around Y (clockwise seen from above for positive turn)
        a = math.radians(turn)
        ca, sa = math.cos(a), math.sin(a)
        Ry = np.array([[ca, 0, sa], [0, 1, 0], [-sa, 0, ca]])
        pos = pos @ Ry.T
        nrm = nrm @ Ry.T

        presets = {
            'full': ((0.0, -0.035, 0.0), 4.35, 27.0),
            'three4': ((0.0, -0.035, 0.0), 4.35, 27.0),
            'bust': ((0.0, 0.47, 0.0), 1.75, 27.0),
            'face': ((0.0, 0.695, 0.035), 0.62, 26.0),
            'face34': ((0.02, 0.695, 0.035), 0.70, 26.0),
            'hand': ((0.262, -0.195, 0.02), 0.52, 28.0),
            'handopen': ((0.262, -0.195, 0.02), 0.52, 28.0),
            'waist': ((0.0, 0.10, 0.0), 1.35, 27.0),
            'torso': ((0.0, 0.27, 0.0), 2.15, 27.0),
            'back': ((0.0, 0.22, 0.0), 2.35, 27.0),
            'legs': ((0.0, -0.52, 0.0), 1.9, 27.0),
            'feet': ((0.0, -0.84, 0.05), 0.95, 27.0),
            'shoulder': ((0.17, 0.36, 0.0), 1.05, 27.0),
        }
        tgt, dist, fov = presets[view]
        # side views pan the target to the side for close-ups
        if view in ('hand', 'handopen') and turn in (180, 270):
            tgt = (tgt[0] if turn == 0 else -tgt[0], tgt[1], tgt[2])
        if view == 'hand' and turn == 0:
            pass
        target = np.array(tgt, dtype=np.float64)
        fw = np.array([0.0, 0.0, -1.0])
        right = np.array([1.0, 0.0, 0.0])
        up = np.array([0.0, 1.0, 0.0])
        cam = target + np.array([0.0, 0.0, dist])
        f = (H * ss / 2.0) / math.tan(math.radians(fov) / 2.0)
        rel = pos - cam
        x = rel @ right
        y = rel @ up
        z = -(rel @ fw) * -1.0  # positive distance along +z from camera
        z = cam[2] - pos[:, 2]
        sx = (W * ss / 2.0) + x * f / z
        sy = (H * ss / 2.0) - y * f / z

        # camera-space lighting directions (x right, y up, z toward viewer)
        lights = {
            'neutral': [((-0.45, 0.55, 0.70), (1.00, 0.95, 0.86), 0.66),
                        ((0.65, 0.05, 0.55), (0.62, 0.74, 0.95), 0.32),
                        ((0.15, 0.35, -0.92), (1.0, 0.82, 0.70), 0.18)],
            'warm': [((-0.35, 0.6, 0.72), (1.0, 0.86, 0.68), 0.80),
                     ((0.7, 0.1, 0.45), (0.55, 0.68, 0.95), 0.20),
                     ((0.0, 0.3, -0.95), (1.0, 0.7, 0.5), 0.16)],
            'cool': [((-0.4, 0.55, 0.73), (0.70, 0.84, 1.0), 0.62),
                     ((0.65, 0.15, 0.5), (0.95, 0.98, 1.0), 0.20),
                     ((0.1, 0.3, -0.94), (0.75, 0.85, 1.0), 0.26)],
        }[light]
        L = []
        for d, col, k in lights:
            wd = right * d[0] + up * d[1] + np.array([0, 0, 1.0]) * d[2]
            L.append((wd / np.linalg.norm(wd), np.array(col, np.float32) * k))

        w, h = W * ss, H * ss
        img = np.zeros((h, w, 3), np.float32)
        img[:] = np.array(bg, np.float32)
        zbuf = np.full((h, w), 1e9, np.float32)
        tri = self.idx
        # quick reject: all vertices behind camera
        ok = (z[tri[:, 0]] > 0.05) & (z[tri[:, 1]] > 0.05) & (z[tri[:, 2]] > 0.05)
        tri = tri[ok]
        amb = np.array([0.34, 0.35, 0.38], np.float32)
        for a0, b0, c0 in tri:
            p0 = np.array([sx[a0], sy[a0], z[a0]])
            p1 = np.array([sx[b0], sy[b0], z[b0]])
            p2 = np.array([sx[c0], sy[c0], z[c0]])
            minx = max(0, int(math.floor(min(p0[0], p1[0], p2[0]))))
            maxx = min(w - 1, int(math.ceil(max(p0[0], p1[0], p2[0]))))
            miny = max(0, int(math.floor(min(p0[1], p1[1], p2[1]))))
            maxy = min(h - 1, int(math.ceil(max(p0[1], p1[1], p2[1]))))
            if maxx < minx or maxy < miny:
                continue
            area = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p2[0] - p0[0]) * (p1[1] - p0[1])
            if abs(area) < 1e-9:
                continue
            xs = np.arange(minx, maxx + 1) + 0.5
            ys = np.arange(miny, maxy + 1) + 0.5
            gx, gy = np.meshgrid(xs, ys)
            w0 = ((p1[0] - gx) * (p2[1] - gy) - (p2[0] - gx) * (p1[1] - gy)) / area
            w1 = ((p2[0] - gx) * (p0[1] - gy) - (p0[0] - gx) * (p2[1] - gy)) / area
            w2 = 1.0 - w0 - w1
            inside = (w0 >= 0) & (w1 >= 0) & (w2 >= 0)
            if not inside.any():
                continue
            # perspective-correct depth via 1/z
            iz = w0 / p0[2] + w1 / p1[2] + w2 / p2[2]
            zz = np.where(inside, 1.0 / np.maximum(iz, 1e-9), 1e9)
            sub = zbuf[miny:maxy + 1, minx:maxx + 1]
            closer = inside & (zz < sub)
            if not closer.any():
                continue
            # interpolate attributes in screen space (good enough for inspection)
            n = (w0[..., None] * nrm[a0] + w1[..., None] * nrm[b0] + w2[..., None] * nrm[c0])
            nl = np.linalg.norm(n, axis=-1, keepdims=True)
            nl[nl < 1e-9] = 1.0
            n = n / nl
            # keep both sides lit
            ndv = n[..., 2]
            n = np.where((ndv < 0)[..., None], -n, n)
            uv = (w0[..., None] * self.uv[a0] + w1[..., None] * self.uv[b0] + w2[..., None] * self.uv[c0])
            tx = np.clip((uv[..., 0] % 1.0) * self.tw, 0, self.tw - 1).astype(np.int32)
            ty = np.clip((uv[..., 1] % 1.0) * self.th, 0, self.th - 1).astype(np.int32)
            base = self.tex[ty, tx]
            sh = np.zeros_like(base)
            for ld, col in L:
                d = np.clip(n @ ld, 0.0, 1.0)[..., None]
                sh += col * 0.0  # placeholder (col already scaled)
                sh += d * col
            col_out = base * (amb + sh)
            # subtle specular from the warm key light
            L0 = L[0][0]
            V = np.array([0.0, 0.0, 1.0])
            Hh = L0 + V
            Hh = Hh / np.linalg.norm(Hh)
            spec = np.clip(n @ Hh, 0.0, 1.0)
            col_out += (spec ** 22)[..., None] * np.array([1.0, 0.94, 0.82], np.float32) * 0.10
            col_out = np.clip(col_out, 0.0, 1.0)
            sub[closer] = zz[closer]
            view = img[miny:maxy + 1, minx:maxx + 1]
            view[closer] = col_out[closer]
        if ss > 1:
            img = img.reshape(H, ss, W, ss, 3).mean(axis=(1, 3))
        out = (np.clip(img, 0, 1) * 255).astype(np.uint8)
        Image.fromarray(out).save(out_path)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--glb', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--views', default='full')
    ap.add_argument('--turns', default='0')
    ap.add_argument('--pose', default='')
    ap.add_argument('--pose-file', default='')
    ap.add_argument('--light', default='neutral')
    ap.add_argument('--size', default='720x900')
    ap.add_argument('--prefix', default='')
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    W, H = [int(v) for v in args.size.split('x')]
    hero = Hero(args.glb)
    pose = {}
    if args.pose:
        pose = json.loads(args.pose)
    pose_key = None
    if args.pose_file:
        poses = json.load(open(args.pose_file))
        if isinstance(poses, dict) and 'tracks' in poses:
            poses = poses['tracks']
        if isinstance(poses, dict) and 'bones' in poses:
            poses = {poses['t']: poses['bones']}
        if '--' and False:
            pass
        key = os.environ.get('POSE_KEY', '')
        pose = poses[key] if key in poses else {}
        pose_times = sorted(poses.keys(), key=float) if key == '*' else [key]
    if args.pose_file and os.environ.get('POSE_KEY', '') == '*':
        for view in [v for v in args.views.split(',') if v]:
            for key in pose_times:
                hero.render(os.path.join(args.out, f"{args.prefix}{view}-t{key}.png"), turn=float(os.environ.get('POSE_TURN', '0')),
                            view=view, pose=poses[key], W=W, H=H, light=args.light)
                print('wrote', key)
        return
    for view in [v for v in args.views.split(',') if v]:
        for t in [float(v) for v in args.turns.split(',') if v]:
            name = f"{args.prefix}{view}{'-t' + str(int(t)) if len(args.turns.split(',')) > 1 else ''}.png"
            hero.render(os.path.join(args.out, name), turn=t, view=view, pose=pose,
                        W=W, H=H, light=args.light)
            print('wrote', os.path.join(args.out, name))


if __name__ == '__main__':
    main()
