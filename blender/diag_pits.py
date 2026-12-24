# Diagnose the two pits under her top: is the surface there one sheet, or are there loose shells / tunnels / inward faces?
import bpy, bmesh, sys
from mathutils import Vector
b = bpy.data.objects['Body']; bm = bmesh.new(); bm.from_mesh(b.data); bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table()
print('V E F', len(bm.verts), len(bm.edges), len(bm.faces), 'euler', len(bm.verts) - len(bm.edges) + len(bm.faces))
print('boundary edges', sum(1 for e in bm.edges if e.is_boundary), 'non-manifold edges', sum(1 for e in bm.edges if not e.is_manifold and not e.is_boundary), 'wire', sum(1 for e in bm.edges if e.is_wire))
# components
seen = set(); comps = []
for v in bm.verts:
    if v.index in seen: continue
    st = [v]; seen.add(v.index); n = 0; lo = Vector((9, 9, 9)); hi = Vector((-9, -9, -9))
    while st:
        u = st.pop(); n += 1
        for k in range(3): lo[k] = min(lo[k], u.co[k]); hi[k] = max(hi[k], u.co[k])
        for e in u.link_edges:
            w = e.other_vert(u)
            if w.index not in seen: seen.add(w.index); st.append(w)
    comps.append((n, tuple(round(x, 3) for x in lo), tuple(round(x, 3) for x in hi)))
comps.sort(reverse=True); print('components', len(comps)); [print('  ', c) for c in comps[:12]]
# faces in the chest zone that face inward (towards the trunk axis) or are tiny/degenerate
zone = [f for f in bm.faces if 1.15 < f.calc_center_median().z < 1.40 and abs(f.calc_center_median().x) < 0.2]
inw = []
for f in zone:
    c = f.calc_center_median(); r = Vector((c.x, c.y, 0)); 
    if r.length > 0.02 and f.normal.dot(r.normalized()) < -0.3: inw.append(c)
print('zone faces', len(zone), 'inward-facing', len(inw))
import collections
bins = collections.Counter((round(c.x / 0.03) * 0.03, round(c.z / 0.03) * 0.03, 'front' if c.y < 0 else 'back') for c in inw)
for k, n in bins.most_common(12): print('   inward cluster x,z', round(k[0], 2), round(k[1], 2), k[2], n)

for c in sorted(inw, key=lambda c: c.x):
    if c.y < 0 and abs(c.x) > 0.14: print('   SIDE inward', round(c.x, 3), round(c.y, 3), round(c.z, 3))
