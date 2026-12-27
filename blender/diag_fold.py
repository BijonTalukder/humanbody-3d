import bpy, bmesh
b = bpy.data.objects['Body']; bm = bmesh.new(); bm.from_mesh(b.data); bm.normal_update()
bad = []
for f in bm.faces:
    n = sum((v.normal for v in f.verts), f.normal * 0)
    if n.length > 0 and f.normal.dot(n.normalized()) < 0.2: bad.append(f)
print('FOLD faces', len(bad))
for f in bad[:40]:
    c = f.calc_center_median(); print('FOLD at', [round(k, 3) for k in c], 'area mm2', round(f.calc_area() * 1e6, 2), 'dot', round(f.normal.dot(sum((v.normal for v in f.verts), f.normal * 0).normalized()), 2))
