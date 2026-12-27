# The skeleton of a gym body, from the landmarks the app already measures (src/bodies.js -> out/landmarks.json).
#   live (Blender MCP):  exec(open('.../blender/rig.py').read()); build('male')
#   headless:            blender -b gym_anatomy_character_<sex>.blend --python rig.py -- <sex> [out.blend]
# Makes the armature "Rig" (bones named for three.js and the poses), skins the body and the head to it with
# automatic weights, and hangs hair, brows, lashes and eyes on the head bone, so they turn with it.
#
# Frames: the app has y up and the figure facing +z; this file has z up and the figure facing -y, and the export
# centres the depth on BodyRef (export.py: depth_shift). So app (x, y, z) is Blender (x, yc - z, y).
import bpy, json, os, sys
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(bpy.data.filepath)) if bpy.data.filepath else os.path.dirname(os.path.abspath(__file__))


def landmarks(sex):
    return json.load(open(os.path.join(HERE, 'out', 'landmarks.json')))[sex]


def mid_depth(mesh_obj, z, x0=-0.12, x1=0.12, band=0.012):
    """Middle of the body front to back at height z, over the trunk (|x| within the band of x0..x1)."""
    ys = [(mesh_obj.matrix_world @ v.co).y for v in mesh_obj.data.vertices
          if abs((mesh_obj.matrix_world @ v.co).z - z) < band and x0 < (mesh_obj.matrix_world @ v.co).x < x1]
    return (min(ys) + max(ys)) / 2 if ys else 0.0


def build(sex='male', weights=True):
    L = landmarks(sex)
    ref, body, head = bpy.data.objects['BodyRef'], bpy.data.objects['Body'], bpy.data.objects['Head']
    ys = [v.co.y for v in ref.data.vertices]
    yc = (min(ys) + max(ys)) / 2
    P = lambda p: Vector((p[0], yc - p[2], p[1]))  # app point -> Blender
    S, E, W, H, K, A = (P(L[k]) for k in 'SEWHKA')
    top = max((head.matrix_world @ v.co).z for v in head.data.vertices)
    tr = L['trunk']  # crotch, waist, chest, shoulder, neck base, chin
    # the spine runs a little behind the middle of the trunk (where the vertebrae are)
    spine_y = lambda z: mid_depth(ref, z) + 0.035
    hips, waist, chest, neck0 = (Vector((0, spine_y(z), z)) for z in (H.z, tr[1], tr[2], tr[4]))
    head0 = Vector((0, spine_y(L['chin']) - 0.005, L['chin'] + 0.04))

    hands = {sx: finger_lines(body.data, Vector((W.x * sx, W.y, W.z)), Vector(((W - E).x * sx, (W - E).y, (W - E).z)).normalized(), sx) for sx in (1, -1)}

    old = bpy.data.objects.get('Rig')
    if old: bpy.data.objects.remove(old, do_unlink=True)
    arm = bpy.data.armatures.new('Rig'); rig = bpy.data.objects.new('Rig', arm)
    bpy.context.scene.collection.objects.link(rig)
    rig.show_in_front = True; arm.display_type = 'OCTAHEDRAL'
    bpy.context.view_layer.objects.active = rig
    for o in bpy.context.view_layer.objects: o.select_set(False)
    rig.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.edit_bones

    def bone(name, h, t, parent=None, connect=False, roll=0.0):
        b = eb.new(name); b.head, b.tail, b.roll = h, t, roll
        if parent: b.parent = eb[parent]; b.use_connect = connect
        return b

    bone('hips', hips, waist)
    bone('spine', waist, chest, 'hips', True)
    bone('chest', chest, neck0, 'spine', True)
    bone('neck', neck0, head0, 'chest', True)
    bone('head', head0, Vector((0, head0.y, top)), 'neck', True)
    for side, sx in (('L', 1), ('R', -1)):
        m = lambda v: Vector((v.x * sx, v.y, v.z))
        F = hands[sx]
        bone(f'shoulder.{side}', m(Vector((0.03, S.y - 0.01, tr[3] + 0.02))), m(S), 'chest')
        bone(f'upper_arm.{side}', m(S), m(E), f'shoulder.{side}', True)
        bone(f'forearm.{side}', m(E), m(W), f'upper_arm.{side}', True)
        bone(f'hand.{side}', m(W), F['middle'][0], f'forearm.{side}', True)  # to the knuckle of the middle finger
        # fingers: three bones each along the middle of the finger; z of each bone towards the palm's back, so a curl is a turn about its x
        palm_back = Vector((sx, 0, 0))  # the palms face the thighs
        for fname, pts in F.items():
            prev = f'hand.{side}'
            for k in range(3):
                b = bone(f'{fname}.0{k + 1}.{side}', pts[k], pts[k + 1], prev, k > 0)
                b.align_roll(palm_back); prev = b.name
        bone(f'thigh.{side}', m(H), m(K), 'hips')
        bone(f'shin.{side}', m(K), m(A), f'thigh.{side}', True)
        ball = Vector((A.x, A.y - 0.13, 0.025))
        bone(f'foot.{side}', m(A), m(ball), f'shin.{side}', True)
        bone(f'toe.{side}', m(ball), m(ball + Vector((0, -0.06, 0))), f'foot.{side}', True)
    # bends: the elbow and the knee bend forward/back, so their roll is set from the joint's own plane (not the fingers: theirs is set above)
    bpy.ops.armature.select_all(action='DESELECT')
    for b in eb:
        if not any(b.name.startswith(f) for f in FINGERS): b.select = True
    bpy.ops.armature.calculate_roll(type='GLOBAL_NEG_Y')
    bpy.ops.object.mode_set(mode='OBJECT')

    if weights:
        # body and head: weights by heat from the bones
        for o in (body, head):
            for m_ in [m_ for m_ in o.modifiers if m_.type == 'ARMATURE']: o.modifiers.remove(m_)
            for vg in list(o.vertex_groups): o.vertex_groups.remove(vg)
        for o in bpy.context.view_layer.objects: o.select_set(False)
        body.select_set(True); head.select_set(True); rig.select_set(True)
        bpy.context.view_layer.objects.active = rig
        bpy.ops.object.parent_set(type='ARMATURE_AUTO', keep_transform=True)
        smooth_weights(body)
        palm_weights(body, rig)
        head_weights(body, head, L['chin'])
        # what sits on the head moves with the head bone as it is
        for c in [c for c in bpy.data.objects if c.parent == head]:
            mw = c.matrix_world.copy()
            c.parent = rig; c.parent_type = 'BONE'; c.parent_bone = 'head'
            c.matrix_world = mw
    return rig


FINGERS = ('thumb', 'index', 'middle', 'ring', 'pinky')


def finger_lines(me, W, ax, sx):
    """The fingers of one hand, found in the mesh: cut across the hand every centimetre past the knuckles, each
    finger is a ring of its own; the middles of its rings are its line. The palms face the thighs and the fingers
    hang, so from the front (-y) they come thumb, index, middle, ring, little. Returns name -> 4 points (knuckle,
    two joints, tip) for three bones."""
    near = set()
    for v in me.vertices:
        d = v.co - W; t = d.dot(ax)
        if t > -0.02 and (d - ax * t).length < 0.09 and v.co.x * sx > 0.3: near.add(v.index)
    ts = {i: (me.vertices[i].co - W).dot(ax) for i in near}
    adj = {i: [] for i in near}
    for e in me.edges:
        a, b = e.vertices
        if a in near and b in near: adj[a].append(b); adj[b].append(a)
    def rings(t0, t1):
        sel = {i for i in near if t0 <= ts[i] < t1}; seen = set(); out = []
        for s in sel:
            if s in seen: continue
            st = [s]; seen.add(s); c = []
            while st:
                u = st.pop(); c.append(u)
                for w in adj[u]:
                    if w in sel and w not in seen: seen.add(w); st.append(w)
            if len(c) > 5: out.append(sum((me.vertices[i].co for i in c), Vector()) / len(c))
        return out
    def chain(line, tip):
        pts = line + [tip]
        seg = [(pts[i + 1] - pts[i]).length for i in range(len(pts) - 1)]
        total = sum(seg)
        def at(f):
            d = f * total
            for i, l in enumerate(seg):
                if d <= l or i == len(seg) - 1: return pts[i].lerp(pts[i + 1], min(1.0, d / l if l else 0))
                d -= l
        return [at(f) for f in (0, 0.45, 0.75, 1.0)]
    out = {}
    def tip_of(c, d):  # the farthest point of the finger on its own line (not of the finger beside it)
        ps = [me.vertices[i].co for i in near if 0 < (me.vertices[i].co - c).dot(d) < 0.04 and ((me.vertices[i].co - c) - d * (me.vertices[i].co - c).dot(d)).length < 0.008]
        return max(ps, key=lambda p: (p - c).dot(d)) if ps else c + d * 0.01
    for name, y0 in (('index', -0.095), ('middle', -0.058), ('ring', -0.025), ('pinky', 0.003)):
        line, y = [], y0
        t = 0.085
        while t < 0.2:
            cs = rings(t, t + 0.008)
            c = min(cs, key=lambda c: abs(c.y - y)) if cs else None
            if c is None or abs(c.y - y) > 0.02:
                if line or t > 0.13: break
                t += 0.01; continue  # not yet apart from its neighbour
            line.append(c); y = c.y; t += 0.01
        if not line: raise RuntimeError(f'the {name} finger was not found ({"left" if sx > 0 else "right"} hand)')
        d = (line[-1] - line[-2]).normalized() if len(line) > 1 else ax
        # the knuckle: where the finger leaves the palm, some 2.5 cm above the web between the fingers (at t 0.06)
        knuckle = line[0] - ax * ((line[0] - W).dot(ax) - 0.06)
        out[name] = chain([knuckle] + line, tip_of(line[-1], d))
    # the thumb lies along the front of the palm, from near the wrist
    th = []
    for k in range(5):
        t0 = 0.0 + 0.015 * k
        ps = [me.vertices[i].co for i in near if t0 <= ts[i] < t0 + 0.012 and me.vertices[i].co.y < -0.098]
        if ps: th.append(sum(ps, Vector()) / len(ps))
    base = W + ax * 0.01 + Vector((0, -0.045, 0))
    d = (th[-1] - th[-2]).normalized() if len(th) > 1 else ax
    out['thumb'] = chain([base] + th, tip_of(th[-1], d))
    return out


def smooth_weights(body, repeat=6):
    """Weights by heat change sharply at a joint, and the skin there folds like a hinge: evened out over the mesh a
    few passes, a joint bends over a wider band of skin, as flesh does. Then each vertex's weights add up to 1."""
    for o in bpy.context.view_layer.objects: o.select_set(False)
    body.select_set(True); bpy.context.view_layer.objects.active = body
    bpy.ops.object.mode_set(mode='WEIGHT_PAINT')
    bpy.ops.object.vertex_group_smooth(group_select_mode='ALL', factor=0.5, repeat=repeat, expand=0.0)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)
    bpy.ops.object.mode_set(mode='OBJECT')


def palm_weights(body, rig):
    """Heat gives most of the palm to the fingers' first bones (they lie nearer than the hand bone), and the palm
    then folds with the fingers. The palm belongs to the hand: below the knuckles a finger's weight goes over to
    it; the thumb keeps only the ball of the thumb, at the front of the palm."""
    sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(min(1.0, max(0.0, (x - a) / (b - a))))
    idx = {vg.name: vg.index for vg in body.vertex_groups}
    for side in ('L', 'R'):
        fa = rig.data.bones[f'forearm.{side}']
        W, ax = fa.tail_local, (fa.tail_local - fa.head_local).normalized()
        hand = body.vertex_groups[f'hand.{side}']
        fingers = {idx[n]: n for n in idx if n.endswith('.' + side) and n.split('.')[0] in FINGERS}
        for v in body.data.vertices:
            t = (v.co - W).dot(ax)
            moved = 0.0
            for g in v.groups:
                n = fingers.get(g.group)
                if not n or g.weight <= 0: continue
                f = sm(0.03, 0.065, t) if not n.startswith('thumb') else sm(-0.06, -0.085, v.co.y)
                if f < 1: moved += g.weight * (1 - f); g.weight *= f
            if moved > 0: hand.add([v.index], moved, 'ADD')


def head_weights(body, head, chin):
    """Heat weighting fails on the head (eyes, mouth and teeth are islands of their own). Its lower edge has to move
    as the neck of the body it is sewn to: there it takes the weights of the nearest body vertex; above the chin it
    goes over to the head bone alone."""
    from mathutils.kdtree import KDTree
    bw = body.matrix_world
    kd = KDTree(len(body.data.vertices))
    for v in body.data.vertices: kd.insert(bw @ v.co, v.index)
    kd.balance()
    bnames = {vg.index: vg.name for vg in body.vertex_groups}
    for vg in list(head.vertex_groups): head.vertex_groups.remove(vg)
    groups = {}
    G = lambda n: groups.setdefault(n, head.vertex_groups.get(n) or head.vertex_groups.new(name=n))
    sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(min(1.0, max(0.0, (x - a) / (b - a))))
    hw = head.matrix_world
    for v in head.data.vertices:
        p = hw @ v.co
        f = sm(chin - 0.01, chin + 0.05, p.z)  # 0 at the seam, 1 from the jaw up
        if f < 1:
            _, j, _ = kd.find(p)
            for g in body.data.vertices[j].groups:
                if g.weight > 0.001: G(bnames[g.group]).add([v.index], g.weight * (1 - f), 'REPLACE')
        if f > 0: G('head').add([v.index], f, 'ADD')


def flex_keys(body, rig, A=0.013):
    """Shape keys flex.L / flex.R (left at 0): the biceps swelling into a peak a little past the middle of the upper
    arm, the inner elbow sunk a little so a bent forearm does not cut into the arm, the forearm's flexors a little
    fuller near the elbow. Made in the rest pose, along the skin's normals; the front of the arm is -y (the palms
    face the thighs). For poses with a bent, tensed arm (a front double biceps)."""
    import math
    me = body.data
    if not me.shape_keys: body.shape_key_add(name='Basis', from_mix=False)
    gi = {vg.name: vg.index for vg in body.vertex_groups}
    front = lambda ax: (Vector((0, -1, 0)) - ax * -ax.y).normalized()
    for side, sx in (('L', 1), ('R', -1)):
        ua, fa = rig.data.bones[f'upper_arm.{side}'], rig.data.bones[f'forearm.{side}']
        S, E, W = ua.head_local, ua.tail_local, fa.tail_local
        a = E - S; L = a.length; a.normalize()
        af = W - E; Lf = af.length; af.normalize()
        f, ff = front(a), front(af)
        iu, ifo = gi[f'upper_arm.{side}'], gi[f'forearm.{side}']
        k = me.shape_keys.key_blocks.get(f'flex.{side}') or body.shape_key_add(name=f'flex.{side}', from_mix=False)
        for v in me.vertices:
            k.data[v.index].co = v.co
            if v.co.x * sx < 0.12: continue
            wu = sum(g.weight for g in v.groups if g.group == iu); wf = sum(g.weight for g in v.groups if g.group == ifo)
            if wu + wf < 0.05: continue
            def around(o, ax, fr):
                d = v.co - o; r = d - ax * d.dot(ax)
                return d.dot(ax), (r.normalized().dot(fr) if r.length > 1e-6 else 0)
            t, c = around(S, a, f); t /= L
            tf, cf = around(E, af, ff); tf /= Lf
            disp = A * math.exp(-((t - 0.56) / 0.2) ** 2) * max(0, c) ** 1.4 * (wu + wf)
            disp -= 0.005 * math.exp(-((t - 1.0) / 0.07) ** 2) * max(0, c) ** 2
            disp += 0.004 * math.exp(-((tf - 0.22) / 0.15) ** 2) * max(0, cf) ** 1.2 * wf
            k.data[v.index].co = v.co + v.normal * disp
        k.value = 0.0


def warmup(rig, fps=30, name='warmup'):
    """A warm-up as people do it before training: breathing, shoulder shrugs, shoulder rolls back and forward, the
    head tipped to each side. Each pose is a turn of a bone in the body's own frame (Blender: x left of the figure,
    y back, z up); the arm keeps hanging as the shoulder lifts (it takes back most of the shoulder's turn, not all,
    so it swings a little, as a loose arm does). Every move eases in and out. Keyed every frame on an action of its
    own; returns the action."""
    import math
    from mathutils import Quaternion
    ease = lambda x: (lambda t: t * t * (3 - 2 * t))(min(1.0, max(0.0, x)))
    rad = math.radians
    sh = {s: (rig.data.bones[f'shoulder.{s}'].tail_local - rig.data.bones[f'shoulder.{s}'].head_local).length for s in 'LR'}

    # the moves, one after another: (frames, function of 0..1 -> pose); a pose holds
    #   up / back: how far the tip of each shoulder goes up / back (m); tilt: the head tipped to his left (+, the top of it to +x) or right, deg;
    #   breath: 0 out .. 1 in
    def shrug(h):  # up in 40 %, held 15 %, down, slower, in 45 %; h: how high (each one a little different)
        def f(t):
            u = ease(t / 0.4) if t < 0.55 else 1 - ease((t - 0.55) / 0.45)
            return {'up': (h * u, h * u), 'back': (0.006 * u, 0.006 * u), 'breath': u}
        return f
    def rolls(direction, n):
        """n turns of the tip of the shoulder without a stop between them: forward, up, back, down (direction 1)
        or the other way; it grows out of rest over most of the first turn and dies into rest over the last."""
        def f(t):
            p = 2 * math.pi * n * t - math.pi / 2  # from the bottom
            r = 0.4 / n
            k = ease(t / r) * (1 - ease((t - (1 - r)) / r))
            u = (0.028 * (math.sin(p) + 1) - 0.004) * k
            b = -0.034 * math.cos(p) * k * direction
            return {'up': (u, u), 'back': (b, b), 'breath': 0.5 * (math.sin(p) + 1) * k}
        return f
    def tilt(t):  # to his left, held, across to the right, held, back to the middle
        return {'tilt': 22 * (ease(t / 0.2) - 2 * ease((t - 0.3) / 0.4) + ease((t - 0.8) / 0.2)),
                'breath': 0.15 * (1 - math.cos(2 * math.pi * t))}
    def rest(t):
        return {'breath': 0.5 - 0.5 * math.cos(2 * math.pi * t)}
    plan = [(45, rest), (52, shrug(0.045)), (57, shrug(0.05)), (49, shrug(0.042)), (20, rest),
            (180, rolls(1, 3)), (15, rest), (124, rolls(-1, 2)), (20, rest), (120, tilt), (40, rest)]
    total = sum(n for n, _ in plan)

    def pose_at(frame):
        f = 0
        for n, fn in plan:
            if frame < f + n: return fn((frame - f) / n)
            f += n
        return {}

    def rot(axis, a): return Quaternion(axis, a)
    def world(p, pr):
        """The turn of each moving bone in the body's frame, for a pose (pr: the pose of his right side, which
        follows the left a moment late, as no one moves both sides quite together)."""
        W = {}
        br = p.get('breath', 0)
        # the upper back rounds a little as the shoulders come forward, and straightens as they go back
        fw = -sum(p.get('back', (0, 0))) / 2 / 0.034
        W['spine'] = rot((1, 0, 0), -rad(1.0) * br + rad(1.0) * fw)
        W['chest'] = rot((1, 0, 0), -rad(2.2) * br + rad(2.5) * fw)  # the chest rises as he breathes in
        W['neck'] = rot((0, 1, 0), rad(p.get('tilt', 0)) * 0.55) @ rot((1, 0, 0), rad(0.6) * br + rad(1.0) * fw)
        W['head'] = rot((0, 1, 0), rad(p.get('tilt', 0))) @ rot((1, 0, 0), rad(0.4) * br)  # the eyes stay level
        for i, (s, sx) in enumerate((('L', 1), ('R', -1))):
            u, b = (p, pr)[i].get('up', (0, 0))[i], (p, pr)[i].get('back', (0, 0))[i]
            # the shoulder bone points out along x: up is a turn about y, back a turn about z
            q = rot((0, 0, 1), sx * math.asin(max(-0.5, min(0.5, b / sh[s])))) @ \
                rot((0, 1, 0), -sx * math.asin(max(-0.5, min(0.5, u / sh[s]))))
            W[f'shoulder.{s}'] = W['chest'] @ q
            W[f'upper_arm.{s}'] = W['chest'] @ q.slerp(Quaternion(), 0.85)  # the arm hangs on as the shoulder lifts
        return W

    act = bpy.data.actions.get(name)
    if act: bpy.data.actions.remove(act)
    rig.animation_data_create()
    act = bpy.data.actions.new(name); rig.animation_data.action = act
    bones = rig.data.bones
    for pb in rig.pose.bones:
        pb.rotation_mode = 'QUATERNION'; pb.rotation_quaternion = Quaternion(); pb.location = (0, 0, 0)
    moving = ['spine', 'chest', 'neck', 'head'] + [f'{n}.{s}' for n in ('shoulder', 'upper_arm') for s in 'LR']
    def parent_turn(W, b):
        p = b.parent
        while p is not None and p.name not in W: p = p.parent
        return W[p.name] if p is not None else Quaternion()
    for fr in range(total + 1):
        W = world(pose_at(fr), pose_at(fr - 3))
        for n in moving:
            b = bones[n]; B = b.matrix_local.to_quaternion()
            # the bone's own turn, in its rest frame, that gives it the turn W[n] in the body's frame under its parent
            pb = rig.pose.bones[n]
            pb.rotation_quaternion = B.inverted() @ parent_turn(W, b).inverted() @ W[n] @ B
            pb.keyframe_insert('rotation_quaternion', frame=fr + 1)
    sc = bpy.context.scene
    sc.render.fps = fps; sc.frame_start = 1; sc.frame_end = total + 1
    return act


def report(rig):
    body = bpy.data.objects['Body']
    names = {b.name for b in rig.data.bones}
    groups = {vg.index: vg.name for vg in body.vertex_groups}
    none = sum(1 for v in body.data.vertices if not any(g.weight > 0.01 and groups.get(g.group) in names for g in v.groups))
    print('bones', len(names), '| body vertices with no bone:', none, 'of', len(body.data.vertices))


if __name__ == '__main__' and '--' in sys.argv:
    a = sys.argv[sys.argv.index('--') + 1:]
    r = build(a[0])
    report(r)
    if len(a) > 1: bpy.ops.wm.save_as_mainfile(filepath=a[1])
