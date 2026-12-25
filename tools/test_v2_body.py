import io, os, sys
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from PIL import Image
from hero_mesh import Mesh, export_glb
from hero_v2_base import load_quaternius, add_retargeted, region_scale_deform, head_only_deform, eye_deform, QDIR

q = load_quaternius()
cfg = {'torso_xz': 0.95, 'arm_xz': 0.92, 'leg_xz': 0.95, 'head_x': 0.96, 'head_z': 0.98}
m = Mesh()
add_retargeted(m, q['parts']['body'], q, uv_scale=1.0, deform=region_scale_deform(cfg))
add_retargeted(m, q['parts']['eyes'], q, uv_scale=1.0, deform=eye_deform(cfg))
add_retargeted(m, q['parts']['brows'], q, uv_scale=1.0, deform=head_only_deform(cfg))
base = Image.open(os.path.join(QDIR, 'T_Superhero_Male_Dark.png')).convert('RGB').resize((1024, 1024), Image.LANCZOS)
nrm = Image.open(os.path.join(QDIR, 'T_Superhero_Male_Normal.png')).convert('RGB').resize((1024, 1024), Image.LANCZOS)
b = io.BytesIO(); base.save(b, 'PNG'); base_bytes = b.getvalue()
b = io.BytesIO(); nrm.save(b, 'PNG'); nrm_bytes = b.getvalue()
out = 'tmp/p8/v2/noah-body.glb'
info = export_glb(out, m, base_bytes, nrm_bytes, 'tmp/p8/v2/noah-body-meta.json')
print(info)
