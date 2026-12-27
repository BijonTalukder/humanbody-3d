import bpy, sys, os, math, traceback, bmesh
from mathutils import Vector
OUT = sys.argv[sys.argv.index('--') + 1]
P = lambda k, d: float(os.environ.get(k, d))
D = os.path.expanduser('~/Apps/mpfb/blender-user/extensions/.user/user_default/mpfb/data')
try: bpy.ops.preferences.addon_enable(module='bl_ext.user_default.mpfb')
except Exception as e: print('enable:', e)
from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.targetservice import TargetService
for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
sc = bpy.context.scene
SEX = os.environ.get('SEX', 'male'); FEM = SEX == 'female'; HT = 1.74 if FEM else 1.75

# ---- the sculpt
bpy.ops.import_scene.gltf(filepath=f'/home/bijon/Desktop/Projects/human-3d /public/models/body-{SEX}.glb', merge_vertices=True)
ms = [o for o in bpy.data.objects if o.type == 'MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in ms: o.select_set(True)
bpy.context.view_layer.objects.active = ms[0]
if len(ms) > 1: bpy.ops.object.join()
body = bpy.context.view_layer.objects.active; body.name = 'Body'
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM'); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
for o in list(bpy.data.objects):
    if o is not body: bpy.data.objects.remove(o, do_unlink=True)
zs = [v.co.z for v in body.data.vertices]; xs = [v.co.x for v in body.data.vertices]
k = HT / (max(zs) - min(zs)); z0 = min(zs); xc = (max(xs) + min(xs)) / 2
for v in body.data.vertices: v.co = Vector(((v.co.x - xc) * k, v.co.y * k, (v.co.z - z0) * k))
body.data.update()
if FEM and P('FLAT', 1):
    # the sculpted bikini is part of the skin: its strings and hems stand out as narrow ridges. Where the surface
    # rises above a smoothed copy of itself by more than a hair, it is laid back onto that copy.
    import numpy as np
    me = body.data
    if 'custom_normal' in me.attributes: me.attributes.remove(me.attributes['custom_normal'])
    n = len(me.vertices); Pn = np.empty(n * 3); me.vertices.foreach_get('co', Pn); Pn = Pn.reshape(n, 3)
    Nn = np.empty(n * 3); me.vertices.foreach_get('normal', Nn); Nn = Nn.reshape(n, 3)
    E2 = np.empty(len(me.edges) * 2, dtype=np.int64); me.edges.foreach_get('vertices', E2); E2 = E2.reshape(-1, 2)
    zz = Pn[:, 2]; reg = (zz > 0.84) & (zz < 1.5) & (np.abs(Pn[:, 0]) < 0.24) & ~((zz > 1.05) & (zz < 1.15))
    deg = np.zeros(n); np.add.at(deg, E2[:, 0], 1); np.add.at(deg, E2[:, 1], 1); deg[deg == 0] = 1
    def smooth(X, mask, it):
        X = X.copy()
        for _ in range(it):
            S = np.zeros_like(X); np.add.at(S, E2[:, 0], X[E2[:, 1]]); np.add.at(S, E2[:, 1], X[E2[:, 0]])
            X[mask] = (S[mask] / deg[mask, None]) * 0.7 + X[mask] * 0.3
        return X
    Ps = smooth(Pn, reg, int(P('FIT', 60)))
    d = ((Pn - Ps) * Nn).sum(1); mark = reg & ((d > P('FTH', 0.0013)) | ((zz > 1.355) & (d > 0.00035)) | ((zz > 1.15) & (zz < 1.36) & (np.abs(d) > P('FTC', 0.0005))))
    for _ in range(3):
        g = mark.copy(); g[E2[:, 0]] |= mark[E2[:, 1]]; g[E2[:, 1]] |= mark[E2[:, 0]]; mark = g & reg
    Pn[mark] = Ps[mark]; Pn = smooth(Pn, mark, 8)
    zone = reg & (zz > 1.15) & (zz < 1.47) & (np.abs(Pn[:, 0]) < 0.2); Pn = smooth(Pn, zone, int(P('ZIT', 250)))
    # the old bikini's knot and ring are folds: skin that turns back on itself. Found by normals that face inward, then relaxed flat
    me.vertices.foreach_set('co', Pn.reshape(-1)); me.update(); me.vertices.foreach_get('normal', Nn.reshape(-1))
    rad = Pn - np.array([0, 0.0, 0]) ; rad[:, 2] = 0; rad[:, 1] -= P('AXY', 0.0); rad /= np.maximum(1e-6, np.linalg.norm(rad, axis=1))[:, None]
    sharp = zone & ((Nn * rad).sum(1) < P('KTH', -0.5))
    print('FOLD seed', int(sharp.sum()), 'bbox', Pn[sharp].min(0).round(3) if sharp.any() else '', Pn[sharp].max(0).round(3) if sharp.any() else '')
    for _ in range(int(P('KR', 10))):
        g = sharp.copy(); g[E2[:, 0]] |= sharp[E2[:, 1]]; g[E2[:, 1]] |= sharp[E2[:, 0]]; sharp = g & zone
    Pn = smooth(Pn, sharp, int(P('KIT', 900))); print('KNOTS', int(sharp.sum()))  # under the top: old cup seams and the knot are ironed out
    # her sculpt's shoulders and arms are made of flat facets a few centimetres across (dense mesh, faceted shape): the outline shows corners.
    # They are rounded by smoothing the shape itself there; hands (fingers) and the trunk are left as they are.
    ax_ = np.abs(Pn[:, 0]); limb = (ax_ > P('LX0', 0.13)) & (ax_ < P('LX1', 0.6)) & (zz > 0.98) & (zz < 1.5)
    if P('LIMB', 35) > 0: Pn = smooth(Pn, limb, int(P('LIMB', 35))); print('LIMBS rounded', int(limb.sum()))
    me.vertices.foreach_set('co', Pn.reshape(-1)); me.update(); print('FLATTENED', int(mark.sum()), 'of', int(reg.sum()))
if P('DEC', 0.3 if FEM else 1) < 1:  # her sculpt is five times his: thinned for phones
    dm = body.modifiers.new('Dec', 'DECIMATE'); dm.ratio = P('DEC', 0.3)
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get()
    nd = bpy.data.meshes.new_from_object(body.evaluated_get(dg), depsgraph=dg); body.modifiers.remove(dm); body.data = nd
    for p in body.data.polygons: p.use_smooth = True
    if P('LONG', 0) > 0:   # decimation leaves long flat edges on smooth limbs, which show as a faceted outline: they are split on the curve
        for _ in range(2):
            bm = bmesh.new(); bm.from_mesh(body.data); bm.normal_update()
            ed = [e for e in bm.edges if e.calc_length() > P('LONG', 0)]
            if not ed: bm.free(); break
            bmesh.ops.subdivide_edges(bm, edges=ed, cuts=1, smooth=P('LSM', 1.0), use_grid_fill=False); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
            bm.to_mesh(body.data); bm.free(); body.data.update(); print('LONG edges split', len(ed), 'verts', len(body.data.vertices))
        for p in body.data.polygons: p.use_smooth = True
if FEM and P('PLUG', 1):
    # the old bikini's knot and rings are tunnels through the skin (the mesh has handles there), which no smoothing removes:
    # the skin around each is cut out, the hole closed with a flat patch, and the patch relaxed into the surface
    bm = bmesh.new(); bm.from_mesh(body.data)
    SIDEBOX = [tuple(float(x) for x in os.environ['SIDEBOX'].split(','))] if os.environ.get('SIDEBOX') else [(0.108, 0.143, 1.207, 1.25)]  # the two knots at the sides of the bust
    BOX = [((-0.04, 0.04), (-0.2, -0.04), (1.215, 1.31))] + [((sx * 0.0 + min(sx * a_, sx * b_), max(sx * a_, sx * b_)), (-0.2, 0.0), (z0_, z1_)) for sx in (1, -1) for a_, b_, z0_, z1_ in SIDEBOX]
    inbox = lambda c, B: all(B[k][0] <= c[k] <= B[k][1] for k in range(3))
    kill = [v for v in bm.verts if any(inbox(v.co, B) for B in BOX)]
    bmesh.ops.delete(bm, geom=kill, context='VERTS')
    near = lambda c: any(all(B[k][0] - 0.02 <= c[k] <= B[k][1] + 0.02 for k in range(3)) for B in BOX)
    edges = [e for e in bm.edges if e.is_boundary and near(e.verts[0].co)]
    r = bmesh.ops.holes_fill(bm, edges=edges, sides=0); bmesh.ops.triangulate(bm, faces=r['faces'])
    for _ in range(3):  # the caps are single big fans: cut finer so they can bend to the surface
        cap = [e for e in bm.edges if near(e.verts[0].co) and near(e.verts[1].co) and e.calc_length() > 0.012]
        if not cap: break
        bmesh.ops.subdivide_edges(bm, edges=cap, cuts=1, use_grid_fill=False); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
    small = bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=12)  # pinholes the sculpt came with
    bmesh.ops.triangulate(bm, faces=small['faces'])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.verts.ensure_lookup_table()
    patch = [v for v in bm.verts if any(inbox(v.co, B) for B in BOX)]
    for _ in range(int(P('PIT', 400))):
        nw = [(v, sum((e.other_vert(v).co for e in v.link_edges), Vector()) / max(1, len(v.link_edges))) for v in patch]
        for v, c in nw: v.co = v.co.lerp(c, 0.6)
    print('PLUG removed', len(kill), 'filled faces', len(r['faces']), 'patch verts', len(patch), 'euler', len(bm.verts) - len(bm.edges) + len(bm.faces), 'boundary', sum(1 for e in bm.edges if e.is_boundary))
    bm.to_mesh(body.data); bm.free(); body.data.update()
    for p in body.data.polygons: p.use_smooth = True
print('BODY verts', len(body.data.vertices), 'bbox y', min(v.co.y for v in body.data.vertices), max(v.co.y for v in body.data.vertices))
def headbox(vs, top, depth=0.13):
    h = [c for c in vs if c.z > top - depth]
    return max(abs(c.x) for c in h) * 2, (min(c.y for c in h) + max(c.y for c in h)) / 2, min(c.y for c in h)
bw, by, bfront = headbox([v.co for v in body.data.vertices], HT)
print('BODY head width', round(bw, 3), 'centre y', round(by, 3), 'front y', round(bfront, 3))
ZF, ZB = P('ZF', 1.445 if FEM else 1.482), P('ZB', 1.53 if FEM else 1.55)
plane = lambda c: ZF + (ZB - ZF) * (c.y + 0.07) / 0.15
# the sculpt's neck is coarse, with sharp grooves: around the cut it is eased, so head and body meet on a calm surface
SB = P('SB', 0.045); bm = bmesh.new(); bm.from_mesh(body.data)
def wgt(c):
    d = plane(c) - c.z; return 1 if d < 0.012 else max(0, 1 - (d - 0.012) / SB)
band = [(v, wgt(v.co)) for v in bm.verts if v.co.z > 1.38 and abs(v.co.x) < 0.12 and plane(v.co) - v.co.z < SB + 0.012 and v.co.z - plane(v.co) < 0.06]
for _ in range(int(P('SIT', 40))):
    nw = [(v, sum((e.other_vert(v).co for e in v.link_edges), Vector()) / max(1, len(v.link_edges)), w) for v, w in band]
    for v, c, w in nw: v.co = v.co.lerp(c, 0.6 * w * w * (3 - 2 * w))
bm.to_mesh(body.data); bm.free(); body.data.update(); print('EASED', len(band))
ref = body.copy(); ref.data = body.data.copy(); ref.name = 'BodyRef'; sc.collection.objects.link(ref); ref.hide_render = True; ref.hide_viewport = False

# ---- the MPFB human
m = TargetService.get_default_macro_info_dict(); m.update(dict(gender=0.0 if FEM else 1.0, age=0.5, muscle=0.8 if FEM else 1.0, weight=0.45 if FEM else 0.5, proportions=1.0, height=0.5, race=dict(asian=0.0, caucasian=1.0, african=0.0)))
b = HumanService.create_human(mask_helpers=True, detailed_helpers=False, extra_vertex_groups=True, feet_on_ground=True, scale=0.1, macro_detail_dict=m)
b.name = 'Head'
skin = 'young_caucasian_female' if FEM else 'young_caucasian_male'
HumanService.set_character_skin(f'{D}/skins/{skin}/{skin}.mhmat', b, skin_type='MAKESKIN', material_instances=False)
def add(path, kind):
    try: HumanService.add_mhclo_asset(path, b, asset_type=kind, subdiv_levels=0, material_type='MAKESKIN', set_up_rigging=False, interpolate_weights=False, import_subrig=False, import_weights=False)
    except Exception: print('ASSET FAIL', path); traceback.print_exc()
BR = 'eyebrow003' if FEM else 'eyebrow009'; HR = 'ponytail01' if FEM else 'short04'
FACE = ({'lr-cheek-bones-incr': 0.5, 'mouth-lowerlip-volume-incr': 0.5, 'mouth-upperlip-volume-incr': 0.5, 'chin-width-decr': 0.3, 'lr-eye-scale-incr': 0.25, 'head-oval': 0.4, 'nose-scale-horiz-decr': 0.3}
        if FEM else {'head-square': 0.5, 'chin-width-incr': 0.5, 'chin-bones-incr': 0.6, 'chin-prominent-incr': 0.35, 'chin-jaw-drop-incr': 0.25, 'lr-cheek-bones-incr': 0.5, 'lr-cheek-volume-decr': 0.4, 'eyebrows-trans-down': 0.4, 'head-fat-decr': 0.3})
T = os.path.expanduser('~/Apps/mpfb/blender-user/extensions/user_default/mpfb/data/targets')
for t, wgt in FACE.items():
    for n in ([t] if not t.startswith('lr-') else ['l-' + t[3:], 'r-' + t[3:]]):
        sub = [d for d in os.listdir(T) if os.path.exists(f'{T}/{d}/{n}.target.gz')]
        if not sub: print('NO TARGET', n); continue
        TargetService.load_target(b, f'{T}/{sub[0]}/{n}.target.gz', weight=wgt, name=n)
add(f'{D}/eyes/low-poly/low-poly.mhclo', 'Eyes'); add(f'{D}/eyebrows/' + BR + '/' + BR + '.mhclo', 'Eyebrows')
add(f'{D}/eyelashes/eyelashes01/eyelashes01.mhclo', 'Eyelashes'); add(f'{D}/hair/{HR}/{HR}.mhclo', 'Hair')
TargetService.bake_targets(b)
for md in list(b.modifiers): b.modifiers.remove(md)
gi = b.vertex_groups['body'].index
bm = bmesh.new(); bm.from_mesh(b.data); dl = bm.verts.layers.deform.active
bmesh.ops.delete(bm, geom=[v for v in bm.verts if gi not in v[dl]], context='VERTS'); bm.to_mesh(b.data); bm.free()
bpy.context.view_layer.update()
W = lambda: [b.matrix_world @ v.co for v in b.data.vertices]
top = max(c.z for c in W()); hw, hy, hfront = headbox(W(), top, 0.13 * top / HT)
s = bw / hw * P('HS', 1.0); b.scale = b.scale * s; bpy.context.view_layer.update()
top = max(c.z for c in W()); hw, hy, hfront = headbox(W(), top)
b.location.z += HT - top + P('DZ', -0.02 if FEM else 0); b.location.y += by - hy + P('DY', 0); bpy.context.view_layer.update()
print('HEAD scale', round(s, 3), 'width', round(hw, 3))

# ---- the cut: a tilted plane through the neck, lower in front
ZF, ZB = P('ZF', 1.445 if FEM else 1.482), P('ZB', 1.53 if FEM else 1.55)
plane = lambda c: ZF + (ZB - ZF) * (c.y + 0.07) / 0.15
PCO = Vector((0, -0.07, ZF)); PNO = Vector((0, -(ZB - ZF), 0.15)).normalized()
bm = bmesh.new(); bm.from_mesh(body.data)
bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=PCO, plane_no=PNO, clear_outer=True, dist=0.00001); bm.to_mesh(body.data); bm.free()
mw = b.matrix_world.copy(); inv = mw.inverted()
bm = bmesh.new(); bm.from_mesh(b.data)
bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=inv @ (PCO - Vector((0, 0, P('TUCK', 0.02)))), plane_no=(mw.to_3x3().transposed() @ PNO).normalized(), clear_inner=True, dist=0.000001); bm.to_mesh(b.data); bm.free()
FADE = P('FADE', 0.055 if FEM else 0.045)
vg = b.vertex_groups.new(name='snap'); col = b.data.color_attributes.new('blend', 'FLOAT_COLOR', 'POINT')
for v in b.data.vertices:
    c = mw @ v.co; t = 1 - min(1, max(0, (c.z - plane(c)) / FADE)); under = c.z < plane(c); t = t * t * (3 - 2 * t)
    vg.add([v.index], t, 'REPLACE'); col.data[v.index].color = (t, t, t, 1)
sd = b.modifiers.new('Sub', 'SUBSURF'); sd.levels = 1; sd.render_levels = 1
sw = b.modifiers.new('Snap', 'SHRINKWRAP'); sw.target = ref; sw.vertex_group = 'snap'; sw.wrap_method = 'NEAREST_SURFACEPOINT'; sw.offset = -P('IN', 0)
dt = b.modifiers.new('Nrm', 'DATA_TRANSFER'); dt.object = ref; dt.use_loop_data = True; dt.data_types_loops = {'CUSTOM_NORMAL'}; dt.loop_mapping = 'POLYINTERP_NEAREST'; dt.vertex_group = 'snap'

# ---- make the head real geometry, then stitch: the body's cut edge is laid on the head so no collar stands proud
bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get()
nm = bpy.data.meshes.new_from_object(b.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
for md in list(b.modifiers): b.modifiers.remove(md)
b.data = nm; bpy.context.view_layer.update()
mw = b.matrix_world.copy(); inv = mw.inverted()
bm = bmesh.new(); bm.from_mesh(b.data)  # the snap leaves the rim ragged: it is cut straight again, just under the body's edge
bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=inv @ (PCO - Vector((0, 0, P('TUCK2', 0.004)))), plane_no=(mw.to_3x3().transposed() @ PNO).normalized(), clear_inner=True, dist=0.000001); bm.to_mesh(b.data); bm.free()
col = b.data.color_attributes['blend']
from mathutils import kdtree
bm = bmesh.new(); bm.from_mesh(body.data); bm.verts.ensure_lookup_table()
edge = [v for v in bm.verts if v.is_boundary and v.co.z > 1.4]
kd = kdtree.KDTree(len(edge)); disp = []
for i, v in enumerate(edge):
    ok, p, n, fi = b.closest_point_on_mesh(inv @ v.co); disp.append(mw @ p - v.co); kd.insert(v.co, i)
kd.balance(); BAND = P('BAND', 0.03); mx = 0
for _ in range(6):  # the offsets are smoothed along the edge so the stitch does not zigzag
    disp = [sum((disp[j] for (c, j, d) in kd.find_range(v.co, 0.006)), Vector()) / max(1, len(kd.find_range(v.co, 0.006))) for v in edge]
for v in bm.verts:
    d = plane(v.co) - v.co.z
    if d > BAND or v.co.z < 1.4: continue
    c, j, dist = kd.find(v.co); t = 1 - max(0, d) / BAND; t = t * t * (3 - 2 * t); v.co = v.co + disp[j] * t; mx = max(mx, disp[j].length * t)
bm.to_mesh(body.data); bm.free(); body.data.update(); print('STITCH edge', len(edge), 'max move mm', round(mx * 1000, 2))
for v in b.data.vertices:  # the tucked rim goes a little under the body
    c = mw @ v.co; d = plane(c) - c.z
    if d > 0: v.co = v.co - v.normal * min(0.002, d * 0.5)
# the body's edge takes its shading normals from the whole sculpt, as the head's band does, so light does not break at the seam
sg = body.vertex_groups.new(name='seam')
for v in body.data.vertices:
    d = plane(v.co) - v.co.z
    if d < 0.02 and v.co.z > 1.4: sg.add([v.index], 1 - max(0, d) / 0.02, 'REPLACE')
for p in body.data.polygons: p.use_smooth = True
dn = body.modifiers.new('Nrm', 'DATA_TRANSFER'); dn.object = ref; dn.use_loop_data = True; dn.data_types_loops = {'CUSTOM_NORMAL'}; dn.loop_mapping = 'POLYINTERP_NEAREST'; dn.vertex_group = 'seam'
bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get()
nb = bpy.data.meshes.new_from_object(body.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg); body.modifiers.remove(dn); body.data = nb
ref.hide_viewport = True; ref.hide_render = True; ref.hide_select = True

# ---- colour: the body takes the skin's tone at the neck, the head fades into it
mat = b.data.materials[0]; nt = mat.node_tree
img = next(n.image for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image)
px = img.pixels[:]; w_, h_ = img.size; uv = b.data.uv_layers.active.data; smp = []
wv = [b.matrix_world @ v.co for v in b.data.vertices]; fy = min(c.y for c in wv)
for poly in b.data.polygons:
    for li in poly.loop_indices:
        vi = b.data.loops[li].vertex_index; c = wv[vi]
        if col.data[vi].color[0] > 0.5:
            u, v_ = uv[li].uv; i = (int(v_ % 1 * h_) * w_ + int(u % 1 * w_)) * 4; smp.append(px[i:i + 3])
med = lambda k: sum(x[k] for x in smp) / len(smp)
tone = Vector((med(0), med(1), med(2))); cnt = len(smp)
tone = Vector([((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in tone]) if img.colorspace_settings.name == 'sRGB' else tone
TAN = Vector((0.86, 0.72, 0.6)) if not FEM else Vector((0.9, 0.78, 0.68))
LIFT = P('LIFT', 1.12 if FEM else 1.0); TAN = TAN * LIFT  # the lift goes on head and body alike, or the neck shows a band
print('TONE', [round(x, 3) for x in tone], cnt)
bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); link = bs.inputs['Base Color'].links[0]; src = link.from_socket
mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; at = nt.nodes.new('ShaderNodeAttribute'); at.attribute_name = 'blend'
nt.links.new(at.outputs['Fac'], mix.inputs[0]); nt.links.new(src, mix.inputs[6]); mix.inputs[7].default_value = (*tone, 1); tn = nt.nodes.new('ShaderNodeMix'); tn.data_type = 'RGBA'; tn.blend_type = 'MULTIPLY'; tn.inputs[0].default_value = 1; tn.inputs[7].default_value = (*TAN, 1)
nt.links.new(mix.outputs[2], tn.inputs[6]); nt.links.new(tn.outputs[2], bs.inputs['Base Color'])
tone = Vector((tone[0] * TAN[0], tone[1] * TAN[1], tone[2] * TAN[2]))
ROUGH = bs.inputs['Roughness'].default_value
bmat = bpy.data.materials.new('BodySkin'); bmat.use_nodes = True; bb = next(n for n in bmat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
bb.inputs['Base Color'].default_value = (*tone, 1); bb.inputs['Roughness'].default_value = ROUGH
body.data.materials.clear(); body.data.materials.append(bmat)
# ---- gym wear: a smooth per-vertex field from the rest pose (so it stays put when posed); the shader cuts it at 0.5
S_, E_ = (Vector((0.165, 0.02, 1.385)), Vector((0.375, 0.03, 1.22))) if FEM else (Vector((0.215, 0.02, 1.38)), Vector((0.36, 0.03, 1.115)))
def capsule(q):
    ab = E_ - S_; t = max(0, min(1.6, (q - S_).dot(ab) / ab.length_squared)); return (q - S_ - ab * t).length
ss = lambda a, b_, x: (lambda t: t * t * (3 - 2 * t))(max(0, min(1, (x - a) / (b_ - a))))
S0_, S1_ = (P('S0', 0.79), P('S1', 1.05)) if FEM else (P('S0', 0.775), P('S1', 1.0))
HX, KX, HZ, KZ = (0.12, 0.175, 0.947, 0.547) if FEM else (0.12, 0.122, 0.93, 0.485)
cl1 = lambda v: max(-1, min(1, v))
def wtop(x, y):   # a real waistband is not a level line: it dips in front and rides up over the hips and the back
    return S1_ + P('WC', 0.022) * cl1(y / 0.1) + P('WS', 0.012) * min(1, x / 0.15)
def hbot(x, z):   # and a leg's hem runs across the thigh, higher on the outside
    axx = HX + (KX - HX) * max(0, min(1, (HZ - z) / (HZ - KZ))); return S0_ + P('HC', 0.03) * cl1((x - axx) / 0.08)
def cloth(c):
    x, y, z = abs(c.x), c.y, c.z; q = Vector((x, y, z))
    if FEM:
        sh = min(z - hbot(x, z), wtop(x, y) - z, 0.36 - x)
        arm = capsule(q) - P('ARM', 0.082)
        band = min(z - P('T0', 1.15), P('T1', 1.36) - P('TS', 0.9) * max(0, x - P('SX1', 0.12)) - z, arm)
        rz = P('NF', 0.125) + (P('NB', 0.10) - P('NF', 0.125)) * ss(-0.03, 0.05, y); rx = P('NX', 0.066)
        hole = (math.sqrt((x / rx) ** 2 + ((z - P('NZ', 1.5)) / rz) ** 2) - 1) * rx
        strap = min(P('SX1', 0.12) - x, hole, z - 1.3, arm + 0.03)
        d_ = max(P('RK', 0.03) - abs(band - strap), 0) / P('RK', 0.03)   # the strap runs into the body of the top in a curve, not a corner
        return max(sh, max(band, strap) + d_ * d_ * P('RK', 0.03) / 4)
    return min(z - hbot(x, z), wtop(x, y) - z, 0.33 - x)
# the wear gets what makes cloth read as cloth: a waistband, a thin side stripe, some thickness at its edges, calmer skin underneath
def trims(c):
    x, y, z = abs(c.x), c.y, c.z
    band = min(wtop(x, y) - z, z - (wtop(x, y) - P('WB', 0.038)))
    if FEM: band = max(band, min(z - P('T0', 1.15), P('T0', 1.15) + 0.03 - z))
    axx = HX + (KX - HX) * max(0, min(1, (HZ - z) / (HZ - KZ)))
    stripe = min(P('STW', 0.011) - abs(y - P('STY', 0.0)), x - axx, wtop(x, y) - P('WB', 0.038) - z, z - hbot(x, z))
    return band, stripe
# a wear edge can only be as smooth as the triangles it crosses: the mesh is made finer along every edge of the wear
for _ in range(int(P('REF', 3))):
    bm = bmesh.new(); bm.from_mesh(body.data); bm.verts.ensure_lookup_table()
    fv = [cloth(v.co) for v in bm.verts]; RL = P('RL', 0.004)
    def close(v):
        if abs(fv[v.index]) < P('RB', 0.009): return True
        bd, st = trims(v.co); return fv[v.index] > 0 and (abs(bd) < 0.006 or abs(st) < 0.006)
    ed = [e for e in bm.edges if e.calc_length() > RL and (close(e.verts[0]) or close(e.verts[1]))]
    if not ed: bm.free(); break
    r_ = bmesh.ops.subdivide_edges(bm, edges=ed, cuts=1, use_grid_fill=False); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
    nf = list({f for g in r_['geom_inner'] + r_['geom_split'] if isinstance(g, bmesh.types.BMVert) for f in g.link_faces})
    bmesh.ops.beautify_fill(bm, faces=nf, edges=list({e for f in nf for e in f.edges if not e.is_boundary}))   # no slivers: they shade as specks
    bm.to_mesh(body.data); bm.free(); body.data.update(); print('REFINE edges', len(ed), 'verts', len(body.data.vertices))
bm = bmesh.new(); bm.from_mesh(body.data)   # slivers (incircle far smaller than circumcircle) shade as specks: they are dissolved
bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=P('SLV', 0.0008)); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
for _ in range(6):   # dissolving can leave a fin (an edge with three faces) or a pinhole: both are mended, and counted
    fins = [e for e in bm.edges if len(e.link_faces) > 2]
    if fins: bmesh.ops.delete(bm, geom=list({sorted(e.link_faces, key=lambda f: f.calc_area())[0] for e in fins}), context='FACES')
    bmesh.ops.delete(bm, geom=[e for e in bm.edges if not e.link_faces], context='EDGES'); bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_edges], context='VERTS')
    bd = [e for e in bm.edges if e.is_boundary]
    r_ = bmesh.ops.holes_fill(bm, edges=bd, sides=16); bmesh.ops.triangulate(bm, faces=[f for f in r_['faces'] if len(f.verts) > 3])
    if not fins and not r_['faces']: break
seen_ = set(); shut = 0   # a pinhole the fill refuses (a pinched ring of a few edges) is closed by drawing its ring to one point
for e in [e for e in bm.edges if e.is_boundary]:
    if e in seen_ or not e.is_valid: continue
    st = [e]; seen_.add(e); ring = []
    while st:
        x = st.pop(); ring.append(x)
        for v in x.verts:
            for y in v.link_edges:
                if y.is_boundary and y not in seen_: seen_.add(y); st.append(y)
    if len(ring) <= 12:
        vs = list({v for x in ring for v in x.verts}); c_ = sum((v.co for v in vs), Vector()) / len(vs)
        bmesh.ops.pointmerge(bm, verts=vs, merge_co=c_); shut += 1; seen_ = {x for x in seen_ if x.is_valid}
bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-7)
r_ = bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=12); bmesh.ops.triangulate(bm, faces=[f for f in r_['faces'] if len(f.verts) > 3])
print('PINHOLES shut', shut)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
print('MESH non-manifold', sum(1 for e in bm.edges if len(e.link_faces) > 2), 'boundary', sum(1 for e in bm.edges if e.is_boundary), 'euler', len(bm.verts) - len(bm.edges) + len(bm.faces))
bm.normal_update(); bm.to_mesh(body.data); bm.free(); body.data.update(); print('SLIVERS dissolved, verts', len(body.data.vertices))
ca = body.data.color_attributes.new('cloth', 'FLOAT_COLOR', 'POINT')
for v in body.data.vertices:
    f = max(0, min(1, 0.5 + cloth(v.co) / 0.08)); ca.data[v.index].color = (f, f, f, 1)
print('CLOTH verts', sum(1 for d in ca.data if d.color[0] > 0.5))
fld = [cloth(v.co) for v in body.data.vertices]
bm = bmesh.new(); bm.from_mesh(body.data); bm.verts.ensure_lookup_table()
inn = [(v, ss(0, 0.02, fld[v.index])) for v in bm.verts if fld[v.index] > 0]
for _ in range(int(P('IRON', 8))):
    nw = [(v, sum((e.other_vert(v).co for e in v.link_edges), Vector()) / max(1, len(v.link_edges)), w) for v, w in inn]
    for v, c, w in nw: v.co = v.co.lerp(c, 0.5 * w)
bm.to_mesh(body.data); bm.free(); body.data.update()
# ironing slides points along the surface, so the fields are taken again where the points now are: the edges stay clean lines
ca = body.data.color_attributes['cloth']; cb = body.data.color_attributes.new('band', 'FLOAT_COLOR', 'POINT'); cs = body.data.color_attributes.new('stripe', 'FLOAT_COLOR', 'POINT')
TH = P('THICK', 0.002); moved = []
for v in body.data.vertices:
    f = cloth(v.co); bd, st = trims(v.co)
    for at, val in ((ca, f), (cb, bd), (cs, st)):
        k = max(0, min(1, 0.5 + val / 0.08)); at.data[v.index].color = (k, k, k, 1)
    if f > -0.012: moved.append((v.index, v.co + v.normal * TH * ss(-0.012, 0.012, f)))
for i_, c in moved: body.data.vertices[i_].co = c
body.data.update(); ca = body.data.color_attributes['cloth']
bt = bmat.node_tree; N = bt.nodes
an = N.new('ShaderNodeAttribute'); an.attribute_name = 'cloth'; gt = N.new('ShaderNodeMath'); gt.operation = 'GREATER_THAN'; gt.inputs[1].default_value = 0.5; bt.links.new(an.outputs['Fac'], gt.inputs[0])
mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs[6].default_value = (*tone, 1); mx.inputs[7].default_value = (0.012, 0.013, 0.016, 1)
bt.links.new(gt.outputs[0], mx.inputs[0]); bt.links.new(mx.outputs[2], bb.inputs['Base Color'])
def layer(attr, colr, prev):   # a trim colour over the cloth colour, where its field passes 0.5
    n = N.new('ShaderNodeAttribute'); n.attribute_name = attr; g = N.new('ShaderNodeMath'); g.operation = 'GREATER_THAN'; g.inputs[1].default_value = 0.5; bt.links.new(n.outputs['Fac'], g.inputs[0])
    m_ = N.new('ShaderNodeMix'); m_.data_type = 'RGBA'; m_.inputs[7].default_value = (*colr, 1); bt.links.new(g.outputs[0], m_.inputs[0])
    if prev is None: m_.inputs[6].default_value = (0.012, 0.013, 0.016, 1)
    else: bt.links.new(prev, m_.inputs[6])
    return m_.outputs[2]
BANDC, STRIPEC = (0.045, 0.048, 0.056), (0.55, 0.56, 0.58)
bt.links.new(layer('stripe', STRIPEC, layer('band', BANDC, None)), mx.inputs[7])
bmat['band_colour'] = BANDC; bmat['stripe_colour'] = STRIPEC
mr = N.new('ShaderNodeMix'); mr.inputs[2].default_value = ROUGH; mr.inputs[3].default_value = 0.8; bt.links.new(gt.outputs[0], mr.inputs[0]); bt.links.new(mr.outputs[0], bb.inputs['Roughness'])
bb.inputs['IOR'].default_value = bs.inputs['IOR'].default_value
for p in body.data.polygons: p.use_smooth = True
def hsv(mt, sat, val):
    e = next((n for n in mt.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if e and e.inputs['Base Color'].links:
        l = e.inputs['Base Color'].links[0]; h = mt.node_tree.nodes.new('ShaderNodeHueSaturation'); h.inputs['Saturation'].default_value = sat; h.inputs['Value'].default_value = val
        mt.node_tree.links.new(l.from_socket, h.inputs['Color']); mt.node_tree.links.new(h.outputs['Color'], e.inputs['Base Color'])
for mt in bpy.data.materials:
    if not mt.node_tree: continue
    if 'eyebrow' in mt.name: hsv(mt, 0.8, 0.35)
    if 'ponytail' in mt.name: hsv(mt, 0.75, 0.38)
    if 'eyelash' in mt.name: hsv(mt, 0.3, 0.12)
    if 'short04' in mt.name: hsv(mt, 0.9, 0.8)
for mt in bpy.data.materials:
    if 'low-poly' in mt.name and mt.node_tree:
        e = next((n for n in mt.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if e and e.inputs['Base Color'].links:
            l = e.inputs['Base Color'].links[0]; h = mt.node_tree.nodes.new('ShaderNodeHueSaturation'); h.inputs['Saturation'].default_value = 0.3; h.inputs['Value'].default_value = 0.85
            mt.node_tree.links.new(l.from_socket, h.inputs['Color']); mt.node_tree.links.new(h.outputs['Color'], e.inputs['Base Color'])
for mt in bpy.data.materials:
    try: mt.surface_render_method = 'DITHERED'
    except Exception: pass

# ---- light, camera, shots
w = bpy.data.worlds[0] if bpy.data.worlds else bpy.data.worlds.new('W'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (0.02, 0.022, 0.03, 1)
def light(name, loc, energy, size, colr=(1, 1, 1)):
    l = bpy.data.lights.new(name, 'AREA'); l.energy = energy; l.size = size; l.color = colr
    o = bpy.data.objects.new(name, l); sc.collection.objects.link(o); o.location = loc
    o.rotation_euler = (Vector((0, 0, 1.2)) - o.location).to_track_quat('-Z', 'Y').to_euler()
light('Key', Vector((2.4, -2.2, 3.0)), 380, 1.0, (1, 0.96, 0.9)); light('Fill', Vector((-2.4, -1.8, 1.4)), 45, 3.0, (0.8, 0.88, 1)); light('Rim', Vector((0.5, 2.8, 2.4)), 320, 2.0, (1, 0.8, 0.65))
cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam')); sc.collection.objects.link(cam); sc.camera = cam
for eng in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
    try: sc.render.engine = eng; break
    except Exception: pass
sc.render.resolution_x = 900; sc.render.resolution_y = 1200
TAG = os.environ.get('TAG', 'g-') + SEX[0] + '-'; ZH = HT - 0.12
def shot(name, target, dist, az, el=0.0, lens=70):
    cam.data.lens = lens; t = Vector(target); a = math.radians(az); e = math.radians(el)
    cam.location = t + Vector((dist * math.sin(a) * math.cos(e), -dist * math.cos(a) * math.cos(e), dist * math.sin(e)))
    cam.rotation_euler = (t - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = f'{OUT}/{TAG}{name}.png'; bpy.ops.render.render(write_still=True); print('RENDER ok', name)
shot('face', (0, 0, ZH), 1.0, 14, 2, 85); shot('neck', (0, 0, ZH - 0.11), 1.5, 40, 5, 85); shot('neckback', (0, 0, ZH - 0.11), 1.5, 150, 8, 85)
shot('34', (0, 0, 1.3), 2.6, 35, 5, 70); shot('front', (0, 0, 0.9), 4.2, 0, 2, 70); shot('back', (0, 0, 0.9), 4.2, 180, 2, 70)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fix_fold import unfold
unfold(body.data)   # last: no speck-making folded triangles, no fins, no pinholes; the neck rim is the only open edge
_bm = bmesh.new(); _bm.from_mesh(body.data)
_nm = sum(1 for e in _bm.edges if len(e.link_faces) > 2); _eu = len(_bm.verts) - len(_bm.edges) + len(_bm.faces); _bm.free()
if _nm or _eu != 1: raise SystemExit(f'MESH FAULT: non-manifold {_nm}, euler {_eu} (wanted 0 and 1)')
bpy.ops.file.pack_all()  # textures travel inside the file
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.path.dirname(os.path.abspath(OUT)), f'gym_anatomy_character_{SEX}.blend')); print('DONE')
