"""Imports a character made with Meshy (rigged and animated through its API)
into the game: public/models/personajes/v2/<id>.glb.

What Meshy gives (scripts/personajes/meshy/crudos/<id>.glb, not in the
repository): one skinned mesh with smooth weights on a Mixamo-like skeleton
of 24 bones in centimetres, whose bones are turned at rest, a 2048 px
texture and one animation clip per action. What the game wants, like the
models of build.py: metres, every bone unturned at rest (so a pose is just
the turn of each bone, as actors.js and characters.js expect), our names for
the bones (hips, spine, head, armL, foreL, handL…), plain nodes at the tips
(headTop, handLTip, footLTip…), a smaller texture and the clips renamed.

    python3 scripts/personajes/importar.py ryuji

Steps: read; rebuild the skeleton unturned and move every clip onto it
(the same motion, bone by bone, in world space); fold the bones nobody moves
into their parent; fix the texture (CHARACTERS below: patches to repaint,
marks to draw); shrink it; thin out the keyframes; write the .glb, with the
rotations and the weights stored as normalized integers
(KHR_mesh_quantization) and the texture as WebP (EXT_texture_webp). Prints
what it wrote and fails if the model breaks the budget.

Needs numpy and Pillow (with WebP).
"""
import io
import json
import math
import os
import struct
import sys

import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
RAW = os.path.join(HERE, 'meshy', 'crudos')
OUT = os.path.join(ROOT, 'public', 'models', 'personajes', 'v2')

BUDGET_KB = 600  # the whole .glb
TEXTURE = 1024  # px a side
KEY_TOLERANCE = math.radians(0.4)  # how far a dropped keyframe may be from the line between its neighbours

# Meshy's bones → ours. The character faces +z and its left is +x. Bones
# mapped to None are folded into their parent (their vertices follow it).
# 'spine' is the lowest of the back, where the table's models bend (the
# game leans them there and the rest of the torso goes with it); above it,
# 'spine1' and 'chest', which hold the shoulders.
BONES = {
    'Hips': 'hips', 'Spine02': 'spine', 'Spine01': 'spine1', 'Spine': 'chest', 'neck': 'neck', 'Head': 'head',
    'headfront': None, 'head_end': None,
    'LeftShoulder': 'shoulderL', 'LeftArm': 'armL', 'LeftForeArm': 'foreL', 'LeftHand': 'handL',
    'RightShoulder': 'shoulderR', 'RightArm': 'armR', 'RightForeArm': 'foreR', 'RightHand': 'handR',
    'LeftUpLeg': 'thighL', 'LeftLeg': 'shinL', 'LeftFoot': 'footL', 'LeftToeBase': 'toeL',
    'RightUpLeg': 'thighR', 'RightLeg': 'shinR', 'RightFoot': 'footR', 'RightToeBase': 'toeR',
}

# Per character: its height (m), what each of Meshy's clips is called in the
# game, and what to fix in the texture. A fix picks the texels of some
# triangles (those whose three corners pass `where`, in metres, at rest) and
# repaints the ones that pass `texel` (r, g, b arrays, 0-255) with `color`
# (a colour, or 'median': the median of the other texels picked). A mark is
# drawn on the surface where a ray from straight ahead (+z) hits it at
# (x, y): a cross of two strokes `size` metres long.
CHARACTERS = {
    'ryuji': {
        'height': 1.85,
        'clips': {
            'Chair_Sit_Idle_M': 'sentado',
            'Confident_Strut': 'caminar',
            'Seated_Fist_Pump': 'ganar',
            'Sit_Finger_Wag_No': 'burla',
            'Sit_Hands_on_Head_Lean_Back': 'perder',
            'Scheming_Hand_Rub': 'frotarse',
            'running': 'correr',
        },
        # more raw files on the same rig, for their clips: the run Meshy
        # gives with the rig (basic_animations), at no cost
        'extra': ['ryuji_correr.glb'],
        'fixes': [
            # the pink of the cuffs, smeared on the shoes
            {'where': lambda p: p[:, 1] < 0.16, 'texel': lambda r, g, b: (r > g + 16) & (r > 50), 'color': 'median'},
        ],
        'marks': [
            # the scar: a cross on his right cheek
            {'at': (-0.047, 1.66), 'size': 0.024, 'width': 0.0035, 'color': (176, 74, 78)},
        ],
    },
    # the wrestler (#132): seated clips for the table, and standing ones for
    # his ron cinematic (#136): stand up, the throw, the chest pound, sit down
    'luchador': {
        'height': 1.95,
        'clips': {
            'Chair_Sit_Idle_M': 'sentado',
            'Seated_Fist_Pump': 'ganar',
            'Sit_Hands_on_Head_Lean_Back': 'perder',
            'Sit_Thumbs_Up_Right': 'burla',
            'Show_Both_Arm_Muscles': 'musculo',
            'Sit_to_Stand_Transition_M': 'levantarse',
            'Stand_to_Sit_Transition_M': 'sentarse',
            'Over_Shoulder_Throw': 'llave',
            'Grip_and_Throw_Down': 'azote',
            'Chest_Pound_Taunt': 'pecho',
            'walking_man': 'caminar',
            'running': 'correr',
            # the dive from the table (#136): up onto it, to the crowd and
            # the splash
            'Regular_Jump': 'saltar',
            'Cheer_with_Both_Hands_Up': 'saludar',
            'Jump_with_Arms_Open': 'plancha',
        },
        'extra': ['luchador_caminar.glb', 'luchador_correr.glb', 'luchador_plancha.glb'],
        # seconds kept of a clip: the dive stops on top of the other one
        'cut': {'plancha': 2.0},
    },
}


# ----------------------------------------------------------------- glTF in
CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def read_glb(path):
    data = open(path, 'rb').read()
    n = struct.unpack('<I', data[12:16])[0]
    gltf = json.loads(data[20:20 + n])
    binary = data[20 + n + 8:]

    def acc(i):
        a = gltf['accessors'][i]
        view = gltf['bufferViews'][a['bufferView']]
        dt = np.dtype(CT[a['componentType']])
        k = NC[a['type']]
        off = view.get('byteOffset', 0) + a.get('byteOffset', 0)
        stride = view.get('byteStride', dt.itemsize * k)
        raw = np.frombuffer(binary, np.uint8, count=stride * (a['count'] - 1) + dt.itemsize * k, offset=off)
        rows = np.lib.stride_tricks.as_strided(raw, (a['count'], dt.itemsize * k), (stride, 1))
        out = rows.copy().view(dt).reshape(a['count'], k).astype(np.float64 if dt == np.float32 else dt)
        if a.get('normalized'):
            out = out.astype(np.float64) / np.iinfo(dt).max
        return out

    def image(i):
        view = gltf['bufferViews'][gltf['images'][i]['bufferView']]
        off = view.get('byteOffset', 0)
        return Image.open(io.BytesIO(binary[off:off + view['byteLength']])).convert('RGB')

    return gltf, acc, image


# ----------------------------------------------------------------- maths
def q_mat(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def mat_q(m):
    t = np.trace(m)
    if t > 0:
        s = math.sqrt(t + 1) * 2
        q = [(m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s, s / 4]
    elif m[0, 0] > m[1, 1] and m[0, 0] > m[2, 2]:
        s = math.sqrt(1 + m[0, 0] - m[1, 1] - m[2, 2]) * 2
        q = [s / 4, (m[0, 1] + m[1, 0]) / s, (m[0, 2] + m[2, 0]) / s, (m[2, 1] - m[1, 2]) / s]
    elif m[1, 1] > m[2, 2]:
        s = math.sqrt(1 + m[1, 1] - m[0, 0] - m[2, 2]) * 2
        q = [(m[0, 1] + m[1, 0]) / s, s / 4, (m[1, 2] + m[2, 1]) / s, (m[0, 2] - m[2, 0]) / s]
    else:
        s = math.sqrt(1 + m[2, 2] - m[0, 0] - m[1, 1]) * 2
        q = [(m[0, 2] + m[2, 0]) / s, (m[1, 2] + m[2, 1]) / s, s / 4, (m[1, 0] - m[0, 1]) / s]
    q = np.array(q)
    return q / np.linalg.norm(q)


def slerp(a, b, t):
    d = np.dot(a, b)
    if d < 0:
        b, d = -b, -d
    if d > 0.9995:
        q = a + (b - a) * t
        return q / np.linalg.norm(q)
    th = math.acos(min(1.0, d))
    return (math.sin((1 - t) * th) * a + math.sin(t * th) * b) / math.sin(th)


def q_angle(a, b):
    return 2 * math.acos(min(1.0, abs(float(np.dot(a, b)))))


def trs(node):
    m = np.eye(4)
    m[:3, :3] = q_mat(node.get('rotation', [0, 0, 0, 1])) * np.asarray(node.get('scale', [1, 1, 1]))
    m[:3, 3] = node.get('translation', [0, 0, 0])
    return m


def sample(times, values, t, rotation):
    """A channel's value at time t (linear, or slerp for rotations)."""
    if t <= times[0]:
        return values[0]
    if t >= times[-1]:
        return values[-1]
    k = int(np.searchsorted(times, t)) - 1
    u = (t - times[k]) / (times[k + 1] - times[k])
    return slerp(values[k], values[k + 1], u) if rotation else values[k] + (values[k + 1] - values[k]) * u


# ----------------------------------------------------------------- skeleton
def read_clips(gltf, acc, joints):
    """Every clip of a file, sampled at its own keyframe times: the world
    matrix of each joint, by the joint's name."""
    nodes = gltf['nodes']
    parent = {c: i for i, n in enumerate(nodes) for c in n.get('children', [])}

    def world(i, local):
        m = local(i)
        while i in parent:
            i = parent[i]
            m = local(i) @ m
        return m

    clips = {}
    for anim in gltf.get('animations', []):
        chans = {}
        for ch in anim['channels']:
            s = anim['samplers'][ch['sampler']]
            chans[(ch['target']['node'], ch['target']['path'])] = (acc(s['input'])[:, 0], acc(s['output']))
        times = np.unique(np.concatenate([v[0] for v in chans.values()]))
        frames = []
        for t in times:
            def local(k):
                n = nodes[k]
                m = np.eye(4)
                r = chans.get((k, 'rotation'))
                q = sample(*r, t, True) if r else n.get('rotation', [0, 0, 0, 1])
                tr = chans.get((k, 'translation'))
                p = sample(*tr, t, False) if tr else n.get('translation', [0, 0, 0])
                sc = chans.get((k, 'scale'))
                s_ = sample(*sc, t, False) if sc else n.get('scale', [1, 1, 1])
                m[:3, :3] = q_mat(q) * np.asarray(s_)
                m[:3, 3] = p
                return m
            frames.append({nodes[i]['name']: world(i, local) for i in joints})
        clips[anim['name'].split('|')[-2] if '|' in anim['name'] else anim['name']] = (times - times[0], frames)
    return clips


def load(cid, extra=()):
    gltf, acc, image = read_glb(os.path.join(RAW, f'{cid}.glb'))
    nodes = gltf['nodes']
    parent = {c: i for i, n in enumerate(nodes) for c in n.get('children', [])}
    skin = gltf['skins'][0]
    joints = skin['joints']
    name = [nodes[i]['name'] for i in joints]
    missing = set(name) - set(BONES)
    if missing:
        sys.exit(f'huesos que no conozco: {sorted(missing)}')

    def world(i, local):
        m = local(i)
        while i in parent:
            i = parent[i]
            m = local(i) @ m
        return m

    rest = {i: world(i, lambda k: trs(nodes[k])) for i in joints}
    ibm = acc(skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
    err = max(np.abs(rest[i] @ ibm[k] - np.eye(4)).max() for k, i in enumerate(joints))
    if err > 1e-3:
        sys.exit(f'el modelo no está atado en su pose de reposo (error {err:.4f})')

    prim = gltf['meshes'][0]['primitives'][0]
    at = prim['attributes']
    mesh = {
        'pos': acc(at['POSITION']), 'nrm': acc(at['NORMAL']), 'uv': acc(at['TEXCOORD_0']),
        'joints': acc(at['JOINTS_0']).astype(np.int64), 'weights': acc(at['WEIGHTS_0']),
        'tris': acc(prim['indices']).reshape(-1, 3).astype(np.int64),
    }
    tex = gltf['materials'][prim.get('material', 0)]['pbrMetallicRoughness']['baseColorTexture']['index']
    texture = image(gltf['textures'][tex]['source'])

    # every clip, of this file and of the extra ones (the same rig: their
    # joints are found by name), by joint
    index = {nodes[i]['name']: i for i in joints}
    clips = {}
    for more in [None, *extra]:
        g, a = (gltf, acc) if more is None else read_glb(os.path.join(RAW, more))[:2]
        g_joints = g['skins'][0]['joints']
        if {g['nodes'][i]['name'] for i in g_joints} != set(index):
            sys.exit(f'{more}: no es el mismo esqueleto')
        for clip, (times, frames) in read_clips(g, a, g_joints).items():
            clips[clip] = (times, [{index[n]: m for n, m in f.items()} for f in frames])
    return {'joints': joints, 'name': name, 'parent': parent, 'nodes': nodes, 'rest': rest,
            'mesh': mesh, 'texture': texture, 'clips': clips}


def rebuild(src, cfg):
    """Our skeleton: unturned at rest, in metres, with our names; Meshy's
    clips moved onto it."""
    joints, name, rest = src['joints'], src['name'], src['rest']
    by_name = dict(zip(name, joints))
    node_parent = src['parent']

    def our_parent(i):
        # the nearest ancestor that stays a bone
        while i in node_parent:
            i = node_parent[i]
            if i in joints and BONES[src['nodes'][i]['name']]:
                return i
        return None

    kept = [i for i, n in zip(joints, name) if BONES[n]]
    names = [BONES[src['nodes'][i]['name']] for i in kept]
    parent = {BONES[src['nodes'][i]['name']]: (BONES[src['nodes'][p]['name']] if p is not None else None)
              for i in kept for p in [our_parent(i)]}
    at = {BONES[src['nodes'][i]['name']]: rest[i][:3, 3] for i in kept}

    # the weights of folded bones go to the bone they fold into
    remap = np.zeros(len(joints), np.int64)
    for k, i in enumerate(joints):
        j = i if BONES[name[k]] else our_parent(i)
        remap[k] = names.index(BONES[src['nodes'][j]['name']])
    m = src['mesh']
    j4 = remap[m['joints']]
    w4 = m['weights'].copy()
    # merge repeated joints in a vertex, strongest first
    jw = []
    for js, ws in zip(j4, w4):
        acc = {}
        for jj, ww in zip(js, ws):
            if ww > 0:
                acc[jj] = acc.get(jj, 0) + ww
        top = sorted(acc.items(), key=lambda x: -x[1])[:4]
        tot = sum(w for _, w in top)
        jw.append(top + [(0, 0.0)] * (4 - len(top)) if tot else [(0, 1.0)] + [(0, 0.0)] * 3)
        if tot:
            jw[-1] = [(jj, ww / tot) for jj, ww in jw[-1]]
    j4 = np.array([[jj for jj, _ in v] for v in jw], np.int64)
    w4 = np.array([[ww for _, ww in v] for v in jw])

    # folded bones nobody moves: check they really don't
    for k, i in enumerate(joints):
        if BONES[name[k]]:
            continue
        p = our_parent(i)
        off0 = np.linalg.inv(rest[p]) @ rest[i]
        for _, frames in src['clips'].values():
            for f in frames:
                d = np.abs(np.linalg.inv(f[p]) @ f[i] - off0).max()
                if d > 1e-3:
                    sys.exit(f'{name[k]} se mueve en una animación y no se puede juntar con su padre')

    # tips: the top of the head, past the fingers, past the toes
    pos = m['pos']
    tips = {'headTop': ('head', np.array([at['head'][0], pos[:, 1].max(), at['head'][2]]))}
    for s in 'LR':
        for bone, frm, tip in ((f'hand{s}', f'fore{s}', f'hand{s}Tip'), (f'toe{s}', f'foot{s}', f'foot{s}Tip')):
            k = names.index(bone)
            mine = pos[(j4[:, 0] == k) & (w4[:, 0] > 0.5)]
            d = at[bone] - at[frm]
            d /= np.linalg.norm(d)
            reach = ((mine - at[bone]) @ d).max() if len(mine) else 0.05
            tips[tip] = (bone, at[bone] + d * reach)

    # the clips: the same world motion on unturned bones
    q_rest = {n: mat_q(rest[i][:3, :3] / np.linalg.norm(rest[i][:3, 0])) for n, i in zip(names, kept)}
    clips = {}
    for meshy, ours in cfg['clips'].items():
        if meshy not in src['clips']:
            sys.exit(f'falta la animación {meshy}')
        times, frames = src['clips'][meshy]
        if ours in cfg.get('cut', {}):
            keep = times <= cfg['cut'][ours] + 1e-6
            times, frames = times[keep], [f for f, k in zip(frames, keep) if k]
        rot = {n: [] for n in names}
        hips = []
        for f in frames:
            world_q = {}
            for n, i in zip(names, kept):
                g = f[i][:3, :3] / np.linalg.norm(f[i][:3, 0])
                world_q[n] = q_mul(mat_q(g), q_inv(q_rest[n]))
            for n in names:
                p = parent[n]
                rot[n].append(q_mul(q_inv(world_q[p]), world_q[n]) if p else world_q[n])
            hips.append(f[kept[names.index('hips')]][:3, 3])
        for n in names:  # one sign along the clip, for interpolation
            r = rot[n]
            for k in range(1, len(r)):
                if np.dot(r[k], r[k - 1]) < 0:
                    r[k] = -r[k]
        clips[ours] = {'times': times, 'rot': {n: np.array(v) for n, v in rot.items()},
                       'hips': np.array(hips) - at['hips']}
    return {'names': names, 'parent': parent, 'at': at, 'tips': tips, 'j4': j4, 'w4': w4, 'clips': clips}


def q_mul(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return np.array([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
                     aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz])


def q_inv(q):
    return np.array([-q[0], -q[1], -q[2], q[3]])


# ----------------------------------------------------------------- texture
def tri_masks(mesh, size, pick):
    """The texels of the picked triangles, as a boolean image."""
    img = Image.new('L', (size, size), 0)
    d = ImageDraw.Draw(img)
    uv = mesh['uv'] * size
    for t in mesh['tris'][pick]:
        d.polygon([tuple(uv[k]) for k in t], fill=255)
    return np.asarray(img) > 0


def ray_front(mesh, x, y):
    """Where a ray from straight ahead at (x, y) first hits: the triangle and
    its barycentric coordinates."""
    p = mesh['pos']
    best = None
    for ti, (a, b, c) in enumerate(mesh['tris']):
        A, B, C = p[a], p[b], p[c]
        # 2D point in triangle on the xy plane, then z there
        v0, v1, v2 = B[:2] - A[:2], C[:2] - A[:2], np.array([x, y]) - A[:2]
        den = v0[0] * v1[1] - v1[0] * v0[1]
        if abs(den) < 1e-12:
            continue
        u = (v2[0] * v1[1] - v1[0] * v2[1]) / den
        v = (v0[0] * v2[1] - v2[0] * v0[1]) / den
        if u < 0 or v < 0 or u + v > 1:
            continue
        z = A[2] + u * (B[2] - A[2]) + v * (C[2] - A[2])
        if best is None or z > best[0]:
            best = (z, ti, np.array([1 - u - v, u, v]))
    if best is None:
        sys.exit(f'nada en ({x}, {y}) para dibujar la marca')
    return best[1], best[2]


def fix_texture(mesh, texture, cfg):
    img = np.asarray(texture).astype(np.int64).copy()
    size = texture.width
    pos = mesh['pos']
    for fix in cfg.get('fixes', []):
        ok = fix['where'](pos)
        pick = ok[mesh['tris']].all(1)
        mask = tri_masks(mesh, size, pick)
        r, g, b = img[..., 0], img[..., 1], img[..., 2]
        bad = mask & fix['texel'](r, g, b)
        color = fix['color']
        if color == 'median':
            color = np.median(img[mask & ~bad], axis=0)
        img[bad] = color
        print(f'  textura: {bad.sum()} píxeles repintados')
    out = Image.fromarray(img.astype(np.uint8))
    d = ImageDraw.Draw(out)
    for mark in cfg.get('marks', []):
        ti, bary = ray_front(mesh, *mark['at'])
        a, b, c = mesh['tris'][ti]
        P = np.array([pos[a], pos[b], pos[c]])
        U = np.array([mesh['uv'][a], mesh['uv'][b], mesh['uv'][c]]) * size
        # the triangle's map from the surface to the texture (least squares)
        e = np.array([P[1] - P[0], P[2] - P[0]])
        f = np.array([U[1] - U[0], U[2] - U[0]])
        M = np.linalg.lstsq(e, f, rcond=None)[0]  # 3x2: a step on the surface → a step in the texture
        at = bary @ U
        h = mark['size'] / 2
        for dx, dy in ((1, 1), (1, -1)):
            step = np.array([dx, dy, 0]) * h / math.sqrt(2)
            p0, p1 = at - step @ M, at + step @ M
            w = max(1, round(np.linalg.norm(np.array([mark['width'], 0, 0]) @ M)))
            d.line([tuple(p0), tuple(p1)], fill=tuple(mark['color']), width=w)
        print(f'  textura: marca en {tuple(int(v) for v in np.round(at))}')
    return out


# ----------------------------------------------------------------- keyframes
def thin(times, values, error):
    """Keyframes that can go: the ones the line (slerp for rotations, with
    4 columns) between the kept neighbours already gives within `error`."""
    rot = values.shape[1] == 4
    keep = [0]
    i = 0
    n = len(times)
    while i < n - 1:
        j = i + 2
        while j < n:
            ok = True
            for k in range(i + 1, j):
                u = (times[k] - times[i]) / (times[j] - times[i])
                if rot:
                    ok = q_angle(slerp(values[i], values[j], u), values[k]) <= error
                else:
                    ok = np.linalg.norm(values[i] + (values[j] - values[i]) * u - values[k]) <= error
                if not ok:
                    break
            if not ok:
                break
            j += 1
        i = j - 1
        keep.append(i)
    return np.array(keep)


# ----------------------------------------------------------------- glTF out
def write(path, mesh, skel, texture):
    blobs, views, accs = [], [], []

    def add(data, target=None):
        off = sum(len(x) for x in blobs)
        raw = data if isinstance(data, bytes) else data.tobytes()
        blobs.append(raw + b'\0' * (-len(raw) % 4))
        v = {'buffer': 0, 'byteOffset': off, 'byteLength': len(raw)}
        if target:
            v['target'] = target
        views.append(v)
        return len(views) - 1

    def accessor(arr, typ, comp, target=None, bounds=False, normalized=False):
        a = {'bufferView': add(arr, target), 'componentType': comp, 'count': len(arr), 'type': typ}
        if normalized:
            a['normalized'] = True
        if bounds:
            a['min'] = arr.min(0).tolist()
            a['max'] = arr.max(0).tolist()
        accs.append(a)
        return len(accs) - 1

    names = skel['names']
    pos = mesh['pos'].astype(np.float32)
    nrm = np.round(mesh['nrm'] / np.linalg.norm(mesh['nrm'], axis=1, keepdims=True) * 127).astype(np.int8)
    nrm = np.concatenate([nrm, np.zeros((len(nrm), 1), np.int8)], 1)  # 4-byte aligned
    uv = mesh['uv'].astype(np.float32)
    j4 = skel['j4'].astype(np.uint8)
    w = np.round(skel['w4'] * 255).astype(np.int64)
    w[:, 0] += 255 - w.sum(1)  # exactly 255 per vertex
    w4 = w.astype(np.uint8)
    idx = mesh['tris'].reshape(-1).astype(np.uint16 if len(pos) < 65536 else np.uint32)
    ibm = np.zeros((len(names), 16), np.float32)
    for k, n in enumerate(names):
        m = np.eye(4)
        m[:3, 3] = -skel['at'][n]
        ibm[k] = m.T.reshape(16)
    prim = {'attributes': {'POSITION': accessor(pos, 'VEC3', 5126, 34962, True),
                           'NORMAL': accessor(nrm, 'VEC3', 5120, 34962, normalized=True),
                           'TEXCOORD_0': accessor(uv, 'VEC2', 5126, 34962),
                           'JOINTS_0': accessor(j4, 'VEC4', 5121, 34962),
                           'WEIGHTS_0': accessor(w4, 'VEC4', 5121, 34962, normalized=True)},
            'indices': accessor(idx, 'SCALAR', 5123 if idx.dtype == np.uint16 else 5125, 34963), 'material': 0}
    # the normals: three int8 and a byte of padding, a 4-byte stride
    views[accs[prim['attributes']['NORMAL']]['bufferView']]['byteStride'] = 4
    ibm_acc = accessor(ibm, 'MAT4', 5126)
    webp = io.BytesIO()
    texture.save(webp, 'WEBP', quality=92, method=6)
    img_view = add(webp.getvalue())

    # nodes: 0 root, 1 mesh, then the bones, then the tips
    nodes = [{'name': 'personaje', 'children': [1, 2]}, {'name': 'malla', 'mesh': 0, 'skin': 0}]
    tips = list(skel['tips'])
    allnames = names + tips
    where = {**skel['at'], **{t: p for t, (_, p) in skel['tips'].items()}}
    up = {**skel['parent'], **{t: b for t, (b, _) in skel['tips'].items()}}
    for n in allnames:
        t = where[n] - (where[up[n]] if up[n] else 0)
        nodes.append({'name': n, 'translation': [round(float(x), 5) for x in t]})
    for k, n in enumerate(allnames):
        if up[n]:
            nodes[2 + allnames.index(up[n])].setdefault('children', []).append(2 + k)

    animations = []
    keys = 0
    for clip, c in skel['clips'].items():
        samplers, channels = [], []
        for k, n in enumerate(names):
            r = c['rot'][n]
            if np.abs(r - [0, 0, 0, 1]).max() < 1e-4:
                continue  # never turns
            keep = thin(c['times'], r, KEY_TOLERANCE)
            keys += len(keep)
            t_acc = accessor(c['times'][keep].astype(np.float32).reshape(-1, 1), 'SCALAR', 5126, bounds=True)
            q = np.round(r[keep] * 32767).astype(np.int16)
            samplers.append({'input': t_acc, 'output': accessor(q, 'VEC4', 5122, normalized=True)})
            channels.append({'sampler': len(samplers) - 1, 'target': {'node': 2 + k, 'path': 'rotation'}})
        hp = c['hips'] + skel['at']['hips']
        keep = thin(c['times'], hp, 0.002)
        t_acc = accessor(c['times'][keep].astype(np.float32).reshape(-1, 1), 'SCALAR', 5126, bounds=True)
        samplers.append({'input': t_acc, 'output': accessor(hp[keep].astype(np.float32), 'VEC3', 5126)})
        channels.append({'sampler': len(samplers) - 1, 'target': {'node': 2 + names.index('hips'), 'path': 'translation'}})
        animations.append({'name': clip, 'samplers': samplers, 'channels': channels})

    gltf = {
        'asset': {'version': '2.0', 'generator': 'riichi-mahjong-aero scripts/personajes/importar.py'},
        'extensionsUsed': ['KHR_mesh_quantization', 'EXT_texture_webp'],
        'extensionsRequired': ['KHR_mesh_quantization', 'EXT_texture_webp'],
        'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': nodes,
        'meshes': [{'name': 'personaje', 'primitives': [prim]}],
        'skins': [{'joints': [2 + k for k in range(len(names))], 'skeleton': 2, 'inverseBindMatrices': ibm_acc}],
        # double-sided: Meshy's hair is a shell that doesn't quite meet the
        # head; from some angles you see through the gap, and the inside of
        # the hair is what should show there
        'materials': [{'name': 'textura', 'doubleSided': True, 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'roughnessFactor': 1, 'metallicFactor': 0}}],
        'textures': [{'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': 0}}}],
        'samplers': [{'magFilter': 9728, 'minFilter': 9987}],
        'images': [{'bufferView': img_view, 'mimeType': 'image/webp'}],
        'animations': animations,
        'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': sum(len(x) for x in blobs)}],
    }
    js = json.dumps(gltf, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    binb = b''.join(blobs)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(binb)))
        f.write(struct.pack('<II', len(js), 0x4E4F534A) + js)
        f.write(struct.pack('<II', len(binb), 0x004E4942) + binb)
    return {'texture': len(webp.getvalue()), 'keys': keys}


def main():
    if len(sys.argv) < 2 or sys.argv[1] not in CHARACTERS:
        sys.exit(f'uso: python3 scripts/personajes/importar.py <{"|".join(CHARACTERS)}>')
    cid = sys.argv[1]
    cfg = CHARACTERS[cid]
    print(f'{cid}: leyendo meshy/crudos/{cid}.glb')
    src = load(cid, cfg.get('extra', ()))
    mesh = src['mesh']
    height = mesh['pos'][:, 1].max() - mesh['pos'][:, 1].min()
    if abs(height - cfg['height']) > 0.03:
        sys.exit(f'mide {height:.2f} m y debería medir {cfg["height"]} m')
    skel = rebuild(src, cfg)
    texture = fix_texture(mesh, src['texture'], cfg).resize((TEXTURE, TEXTURE), Image.LANCZOS)
    path = os.path.join(OUT, f'{cid}.glb')
    info = write(path, mesh, skel, texture)
    kb = os.path.getsize(path) / 1024
    print(f'  {len(mesh["tris"])} triángulos, {len(mesh["pos"])} vértices, {len(skel["names"])} huesos')
    print(f'  animaciones: {", ".join(f"{k} ({v["times"][-1]:.1f} s)" for k, v in skel["clips"].items())}; {info["keys"]} claves')
    print(f'  textura {TEXTURE} px: {info["texture"] / 1024:.0f} kB')
    print(f'  escribió {os.path.relpath(path, ROOT)}: {kb:.0f} kB')
    if kb > BUDGET_KB:
        sys.exit(f'pasa el presupuesto de {BUDGET_KB} kB')


if __name__ == '__main__':
    main()
