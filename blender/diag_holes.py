import bpy, bmesh
from mathutils import Vector
b = bpy.data.objects['Body']; bm = bmesh.new(); bm.from_mesh(b.data)
be = [e for e in bm.edges if e.is_boundary and e.verts[0].co.z < 1.4]; seen = set()
for e in be:
    if e in seen: continue
    st = [e]; seen.add(e); loop = []
    while st:
        x = st.pop(); loop.append(x)
        for v in x.verts:
            for y in v.link_edges:
                if y.is_boundary and y not in seen: seen.add(y); st.append(y)
    c = sum((x.verts[0].co for x in loop), Vector()) / len(loop); ext = max((x.verts[0].co - c).length for x in loop)
    print('HOLE edges', len(loop), 'centre', [round(k, 3) for k in c], 'radius mm', round(ext * 1000, 1))
for e in bm.edges:
    if not e.is_manifold and not e.is_boundary: print('NONMANIFOLD at', [round(k, 3) for k in (e.verts[0].co + e.verts[1].co) / 2])
