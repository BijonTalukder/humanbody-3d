import bpy, bmesh, sys, math
sex = sys.argv[-1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=f'/home/bijon/Desktop/Projects/human-3d /public/models/body-{sex}.glb', merge_vertices=True)
o = max((o for o in bpy.data.objects if o.type == 'MESH'), key=lambda o: len(o.data.vertices))
bm = bmesh.new(); bm.from_mesh(o.data); M = o.matrix_world
zs = [(M @ v.co).z for v in bm.verts]; H = max(zs) - min(zs); xs = [abs((M @ v.co).x) for v in bm.verts]; W = max(xs)
print('SRC', sex, 'verts', len(bm.verts), 'faces', len(bm.faces), 'H', round(H, 3), 'halfwidth', round(W, 3))
for name, lo, hi in (('trunk', 0, 0.3), ('upper arm', 0.4, 0.62), ('forearm', 0.62, 0.85)):
    L = []; A = []
    for e in bm.edges:
        c = M @ ((e.verts[0].co + e.verts[1].co) / 2)
        if lo * W <= abs(c.x) < hi * W and len(e.link_faces) == 2:
            L.append(e.calc_length() / H * 1.74 * 1000); A.append(math.degrees(e.calc_face_angle(0)))
    L.sort(); A.sort(); n = len(L)
    print('SRC', name, 'edges', n, 'len mm median', round(L[n // 2], 2), 'p95', round(L[int(n * .95)], 2), 'max', round(L[-1], 1), '| bend deg median', round(A[n // 2], 2), 'p95', round(A[int(n * .95)], 1), 'p99', round(A[int(n * .99)], 1))
