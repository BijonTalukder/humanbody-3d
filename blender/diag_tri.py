import bpy, bmesh
o = bpy.data.objects['Body']; bm = bmesh.new(); bm.from_mesh(o.data)
ca = bm.verts.layers.float_color.get('cloth') or bm.verts.layers.color.get('cloth')
q = []
for f in bm.faces:
    a, b, c = [e.calc_length() for e in f.edges][:3]; s = (a + b + c) / 2; A = f.calc_area()
    if A <= 0 or a * b * c == 0: q.append((0, f)); continue
    r = A / s; R = a * b * c / (4 * A); q.append((2 * r / R, f))   # 1 = equilateral, 0 = sliver
allq = sorted(x for x, _ in q)
print('TRI all', len(allq), 'below0.1', sum(1 for x in allq if x < 0.1), 'below0.02', sum(1 for x in allq if x < 0.02), 'median', round(allq[len(allq)//2], 3))
if ca:
    e = sorted(x for x, f in q if any(0.05 < v[ca][0] < 0.95 for v in f.verts))
    print('TRI edge-zone', len(e), 'below0.1', sum(1 for x in e if x < 0.1), 'below0.02', sum(1 for x in e if x < 0.02), 'median', round(e[len(e)//2], 3))
