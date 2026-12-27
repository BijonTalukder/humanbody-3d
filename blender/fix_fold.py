import bpy, bmesh
from mathutils import Vector
def _folded(bm, area):
    out = []
    for f in bm.faces:
        n = sum((v.normal for v in f.verts), Vector())
        if n.length > 0 and f.normal.dot(n.normalized()) < 0.2 and f.calc_area() < area: out.append(f)
    return out
def _mend(bm):
    for _ in range(8):
        fins = [e for e in bm.edges if len(e.link_faces) > 2]
        if fins: bmesh.ops.delete(bm, geom=list({sorted(e.link_faces, key=lambda f: f.calc_area())[0] for e in fins}), context='FACES')
        bmesh.ops.delete(bm, geom=[e for e in bm.edges if not e.link_faces], context='EDGES'); bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_edges], context='VERTS')
        r = bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=12); bmesh.ops.triangulate(bm, faces=[f for f in r['faces'] if len(f.verts) > 3])
        seen = set(); shut = 0
        for e in [e for e in bm.edges if e.is_boundary]:
            if not e.is_valid or e in seen: continue
            st = [e]; seen.add(e); ring = []
            while st:
                x = st.pop(); ring.append(x)
                for v in x.verts:
                    for y in v.link_edges:
                        if y.is_boundary and y not in seen: seen.add(y); st.append(y)
            if len(ring) <= 12:
                vs = list({v for x in ring for v in x.verts}); bmesh.ops.pointmerge(bm, verts=vs, merge_co=sum((v.co for v in vs), Vector()) / len(vs)); shut += 1
                seen = {x for x in seen if x.is_valid}
        if not fins and not r['faces'] and not shut: break
def unfold(me, area=4e-6, rounds=8):
    '''Tiny triangles that face the other way than the surface round them shade as dark specks: each is drawn to a point, and the mesh mended.'''
    bm = bmesh.new(); bm.from_mesh(me); total = 0
    for _ in range(rounds):
        bm.normal_update(); bad = _folded(bm, area)
        if not bad: break
        used = set()
        for f in bad:
            if not f.is_valid or any((not v.is_valid) or v in used for v in f.verts): continue
            vs = list(f.verts); used.update(vs); bmesh.ops.pointmerge(bm, verts=vs, merge_co=f.calc_center_median()); total += 1
        _mend(bm)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.normal_update()
    print('UNFOLD merged', total, 'left', len(_folded(bm, 1)), 'non-manifold', sum(1 for e in bm.edges if len(e.link_faces) > 2), 'boundary', sum(1 for e in bm.edges if e.is_boundary), 'euler', len(bm.verts) - len(bm.edges) + len(bm.faces))
    bm.to_mesh(me); bm.free(); me.update()
if __name__ == '__main__':
    unfold(bpy.data.objects['Body'].data)
