"""Phase 3 rig helpers: ankle (foot), finger and jaw helper bones.

They are added as flat joints beside the eleven gameplay driver bones, so the
Rapier ragdoll, colliders and save data never change.  Vertices are reweighted
by region: boot/foot geometry below the ankle blends onto the foot helper,
finger tubes tagged by add_hand() move to their finger helper, and Bonehead's
mandible moves to the jaw helper.
"""
from hero_mesh import SHIN_L, SHIN_R, ARM_LL, ARM_LR

FINGER_BASES = {
    'index': (0.247, -0.226, 0.036),
    'middle': (0.247, -0.226, 0.017),
    'ring': (0.247, -0.226, -0.003),
    'little': (0.247, -0.226, -0.022),
    'thumb': (0.229, -0.176, 0.029),
}
ANKLE_L = (0.11, -0.86, 0.0)
ANKLE_R = (-0.11, -0.86, 0.0)
JAW_HINGE = (0.0, 0.656, -0.008)
WRIST_L = (0.247, -0.155, 0.0)
WRIST_R = (-0.247, -0.155, 0.0)

FINGER_FLYERS = {'noah', 'riot-rex'}
PHASE6_FLYERS = {'nine-to-five', 'vacation-disaster', 'castaway', 'crash-nurse'}
PHASE7_FLYERS = {'dusty-drifter', 'jack-crash', 'viper-vale', 'jungle-jinx'}
PHASE8_FLYERS = {'emerald-ace', 'midnight-mercy', 'throttle', 'chrome-reaper'}
PHASE8_WRIST_ONLY = {'throttle', 'chrome-reaper'}
TIE_PIVOT = (0.0, 0.462, 0.142)
PACK_PIVOT = (0.0, 0.27, -0.19)
RADIO_PIVOT = (0.136, 0.446, 0.104)
MAP_PIVOT = (0.0, 0.20, 0.30)
MAP_CREASE_L = (-0.10, 0.20, 0.30)
MAP_CREASE_R = (0.10, 0.20, 0.30)
BEADS_PIVOT = (0.0, 0.470, 0.095)
MARK1_L = (0.208, -0.271, 0.099)
MARK2_L = (0.208, -0.323, 0.099)
SHIELD_PIVOT = (0.030, 0.262, -0.173)
SWORD_PIVOT = (-0.020, 0.220, -0.145)
COAT_L = (0.085, 0.080, -0.090)
COAT_R = (-0.085, 0.080, -0.090)
WATCH_PIVOT = (0.292, -0.086, 0.018)
LATCH_PIVOT = (-0.088, 0.606, 0.146)
PISTON_L = (0.190, 0.452, -0.044)
PISTON_R = (-0.190, 0.452, -0.044)
EYE_L = (0.040, 0.668, 0.114)
EYE_R = (-0.040, 0.668, 0.114)
CENTER_EYE = (0.000, 0.690, 0.124)
CRATE_PIVOT = (0.000, -0.822, 0.455)
SHADES_PIVOT = (0.000, 0.855, 0.050)
LOCK_PIVOT = (-0.032, 0.838, 0.036)
WAVE1_PIVOT = (0.075, 0.505, 0.030)
WAVE2_PIVOT = (0.105, 0.300, 0.070)
CARD_PIVOT = (-0.262, -0.300, 0.080)
DRAPE_PIVOT = (0.100, 0.190, -0.010)
FRINGE_PIVOT = (-0.020, 0.836, 0.042)
BOB_PIVOT = (0.000, 0.720, -0.060)
POM_R_PIVOT = (-0.232, -0.232, 0.047)
POM_L_PIVOT = (0.232, -0.232, 0.047)
PONY_PIVOT = (0.000, 0.862, -0.058)
PONY_TIP_PIVOT = (0.000, 0.778, -0.207)


FINGER_FLYERS_P5 = FINGER_FLYERS | PHASE6_FLYERS | PHASE7_FLYERS | {'captain-catastrophe', 'marisol-vega', 'vesper-hex', 'simone-sparks'} | (PHASE8_FLYERS - PHASE8_WRIST_ONLY)
WRIST_FLYERS_P5 = FINGER_FLYERS | PHASE6_FLYERS | PHASE7_FLYERS | PHASE8_FLYERS | {'captain-catastrophe', 'marisol-vega', 'vesper-hex', 'simone-sparks'}


def helpers_for(char):
    out = [('footL', ANKLE_L), ('footR', ANKLE_R)]
    if char in WRIST_FLYERS_P5:
        out.append(('wristL', WRIST_L))
        out.append(('wristR', WRIST_R))
    if char in FINGER_FLYERS_P5:
        for suffix, sx in (('L', 1.0), ('R', -1.0)):
            for name, (x, y, z) in FINGER_BASES.items():
                out.append((name + suffix, (sx * x, y, z)))
    if char == 'nine-to-five':
        out.append(('tie', TIE_PIVOT))
    if char == 'crash-nurse':
        out.append(('mark1L', MARK1_L))
        out.append(('mark2L', MARK2_L))
    if char == 'bonehead':
        out.append(('jaw', JAW_HINGE))
        out.append(('bowtie', (0.0, 0.470, 0.108)))
    if char == 'dusty-drifter':
        out.append(('pack', PACK_PIVOT))
    if char == 'jack-crash':
        out.append(('radio', RADIO_PIVOT))
    if char == 'emerald-ace':
        out.append(('shield', SHIELD_PIVOT))
        out.append(('sword', SWORD_PIVOT))
    if char == 'midnight-mercy':
        out.append(('coatL', COAT_L))
        out.append(('coatR', COAT_R))
        out.append(('watch', WATCH_PIVOT))
    if char == 'throttle':
        out.append(('latch', LATCH_PIVOT))
    if char == 'chrome-reaper':
        out.append(('pistonL', PISTON_L))
        out.append(('pistonR', PISTON_R))
        out.append(('eyeL', EYE_L))
        out.append(('eyeR', EYE_R))
        out.append(('centerEye', CENTER_EYE))
        out.append(('crate', CRATE_PIVOT))
    if char == 'marisol-vega':
        out.append(('shades', SHADES_PIVOT))
        out.append(('lock', LOCK_PIVOT))
        out.append(('wave1', WAVE1_PIVOT))
        out.append(('wave2', WAVE2_PIVOT))
    if char == 'vesper-hex':
        out.append(('card', CARD_PIVOT))
        out.append(('drape', DRAPE_PIVOT))
        out.append(('fringe', FRINGE_PIVOT))
        out.append(('bob', BOB_PIVOT))
    if char == 'simone-sparks':
        out.append(('pomR', POM_R_PIVOT))
        out.append(('pomL', POM_L_PIVOT))
        out.append(('pony', PONY_PIVOT))
        out.append(('ponyTip', PONY_TIP_PIVOT))
    if char == 'jungle-jinx':
        out.append(('map', MAP_PIVOT))
        out.append(('mapFoldL', MAP_CREASE_L))
        out.append(('mapFoldR', MAP_CREASE_R))
        out.append(('beads', BEADS_PIVOT))
    return out


def _clamp01(v):
    return max(0.0, min(1.0, v))


def apply_rig_helpers(mesh, char):
    helpers = helpers_for(char)
    idx = {name: 11 + i for i, (name, _) in enumerate(helpers)}
    # 1. boots and feet below the ankle blend from shin to foot helper
    for i, j in enumerate(mesh.joints):
        y = mesh.pos[i][1]
        if j[0] not in (SHIN_L, SHIN_R):
            continue
        w_foot = _clamp01((-0.775 - y) / 0.090)
        if w_foot <= 0:
            continue
        w_foot = w_foot * w_foot * (3.0 - 2.0 * w_foot)
        foot = idx['footL' if j[0] == SHIN_L else 'footR']
        new_j = [0, 0, 0, 0]
        new_w = [0.0, 0.0, 0.0, 0.0]
        k = 0
        for jj, ww in zip(mesh.joints[i], mesh.weights[i]):
            if ww <= 0:
                continue
            if jj == j[0]:
                if 1.0 - w_foot > 0.001:
                    new_j[k] = jj
                    new_w[k] = ww * (1.0 - w_foot)
                    k += 1
                new_j[k] = foot
                new_w[k] = ww * w_foot
                k += 1
            else:
                new_j[k] = jj
                new_w[k] = ww
                k += 1
        mesh.joints[i] = new_j
        mesh.weights[i] = new_w
    def set_helper(i, hi, w):
        w = _clamp01(w)
        if w <= 0.0005:
            return
        new_j = [0, 0, 0, 0]
        new_w = [0.0, 0.0, 0.0, 0.0]
        pairs = []
        for jj, ww in zip(mesh.joints[i], mesh.weights[i]):
            if ww <= 0 or jj == hi:
                continue
            pairs.append((jj, ww * (1.0 - w)))
        if w >= 0.999:
            pairs = []
        pairs.append((hi, w if w < 0.999 else 1.0))
        pairs = sorted(pairs, key=lambda x: -x[1])[:4]
        tot = sum(v for _, v in pairs) or 1.0
        for k, (jj, ww) in enumerate(pairs):
            new_j[k] = jj
            new_w[k] = ww / tot
        mesh.joints[i] = new_j
        mesh.weights[i] = new_w

    # 1b. Phase 7/05: hands and gloves follow the wrist helper below the wrist
    # pivot, so the authored wrist angles pose the whole hand (flat palm plant,
    # pointing finger) instead of only the fingers.  Applies to every flyer
    # that carries a wrist helper, including Captain, Riot and the wrist-only
    # armoured pair.
    if 'wristL' in idx and 'wristR' in idx:
        for i, j in enumerate(mesh.joints):
            if j[0] not in (ARM_LL, ARM_LR):
                continue
            y = mesh.pos[i][1]
            w_wrist = _clamp01((-0.150 - y) / 0.050)
            if w_wrist <= 0:
                continue
            w_wrist = w_wrist * w_wrist * (3.0 - 2.0 * w_wrist)
            set_helper(i, idx['wristL' if j[0] == ARM_LL else 'wristR'], w_wrist)
    # 1c. Phase 4: the continuous wrist/palm root blends from the forearm into
    # the wrist helper.  Only vertices recorded by add_noah_hand() are touched,
    # so cuff cloth stays rigid to the forearm.
    for (v0, v1, suffix) in getattr(mesh, 'wrist_spans', []):
        helper = 'wrist' + suffix
        if helper not in idx:
            continue
        hi = idx[helper]
        for i in range(v0, v1):
            y = mesh.pos[i][1]
            w_wrist = _clamp01((-0.150 - y) / 0.040)
            if w_wrist <= 0.0:
                continue
            w_wrist = w_wrist * w_wrist * (3.0 - 2.0 * w_wrist)
            set_helper(i, hi, w_wrist)
    # 2. tagged parts move rigidly (or with a fixed blend) to their helper
    for (v0, v1, helper, weight) in mesh.tags:
        if helper not in idx:
            continue
        hi = idx[helper]
        for i in range(v0, v1):
            set_helper(i, hi, weight)
    # 2b. smooth helper ramps (camera strap, sling) blend per vertex along the tube
    for (v0, v1, helper, w0, w1) in getattr(mesh, 'ramps', []):
        if helper not in idx:
            continue
        hi = idx[helper]
        n = max(1, v1 - v0 - 1)
        for i in range(v0, v1):
            u = (i - v0) / n
            set_helper(i, hi, w0 + (w1 - w0) * u)
    return helpers
