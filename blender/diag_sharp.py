import bpy, bmesh, collections, math
o = next(o for o in bpy.data.objects if o.type == 'MESH' and len(o.data.vertices) > 40000 and not o.name.startswith('BodyRef'))
print('OBJ', o.name)
bm = bmesh.new(); bm.from_mesh(o.data)
M = o.matrix_world
b = collections.Counter(); pts = collections.defaultdict(list)
for e in bm.edges:
    if len(e.link_faces) != 2: continue
    c = M @ ((e.verts[0].co + e.verts[1].co) / 2)
    if not (1.12 < c.z < 1.38 and c.y < 0.03): continue
    if e.calc_face_angle(0) > math.radians(70):
        k = (round(c.x / 0.02) * 0.02, round(c.z / 0.02) * 0.02); b[k] += 1; pts[k].append(c)
for k, n in b.most_common(14):
    P = pts[k]; print('SHARP x,z', round(k[0], 2), round(k[1], 2), n, 'y', round(min(p.y for p in P), 3), round(max(p.y for p in P), 3), 'x', round(min(p.x for p in P), 3), round(max(p.x for p in P), 3), 'z', round(min(p.z for p in P), 3), round(max(p.z for p in P), 3))
