// Run in the browser on /newbody.html (it exposes __t): carries the old body's muscle-group map (one byte per vertex)
// over to the new body, whose vertices are others. Each new vertex takes the label of the nearest old vertex that faces
// the same way (so a point on the arm does not take the label of the ribs next to it).
// Returns { sex, count, base64, mean, max, far } — write base64 to public/models/new/<sex>.groups.bin.
async (sex) => {
  const { THREE, GLTFLoader, DRACOLoader } = __t;
  const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('/draco/'));
  const H = { male: 1.75, female: 1.74 }[sex];
  const [og, ng, bytes] = await Promise.all([
    loader.loadAsync(`/models/body-${sex}.glb`), loader.loadAsync(`/models/new/${sex}.glb?t=${Date.now()}`),
    fetch(`/models/body-${sex}.groups.bin`).then((r) => r.arrayBuffer()),
  ]);
  let om, nm;
  og.scene.updateMatrixWorld(true); ng.scene.updateMatrixWorld(true);
  og.scene.traverse((o) => { if (o.isMesh) om = o; });
  ng.scene.traverse((o) => { if (o.isMesh && o.geometry.attributes._cloth) nm = o; });
  const a = om.geometry; a.applyMatrix4(om.matrixWorld); a.computeBoundingBox();
  const bb = a.boundingBox, k = H / (bb.max.y - bb.min.y);
  a.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2); a.scale(k, k, k);
  if (!a.attributes.normal) a.computeVertexNormals();
  const b = nm.geometry; b.applyMatrix4(nm.matrixWorld);
  const ids = new Uint8Array(bytes), ap = a.attributes.position, an = a.attributes.normal, bp = b.attributes.position, bn = b.attributes.normal;
  if (ids.length !== ap.count) throw new Error(`old map ${ids.length} / old mesh ${ap.count}`);
  const C = 0.012, key = (x, y, z) => `${Math.floor(x / C)},${Math.floor(y / C)},${Math.floor(z / C)}`, grid = new Map();
  for (let i = 0; i < ap.count; i++) { const q = key(ap.getX(i), ap.getY(i), ap.getZ(i)); (grid.get(q) || grid.set(q, []).get(q)).push(i); }
  const out = new Uint8Array(bp.count); let sum = 0, max = 0, far = 0;
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i), nx = bn.getX(i), ny = bn.getY(i), nz = bn.getZ(i);
    let best = -1, bd = 1e9;
    for (let r = 1; r <= 6 && best < 0; r++) {
      const cx = Math.floor(x / C), cy = Math.floor(y / C), cz = Math.floor(z / C);
      for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) for (let dz = -r; dz <= r; dz++) {
        const cell = grid.get(`${cx + dx},${cy + dy},${cz + dz}`); if (!cell) continue;
        for (const j of cell) {
          const d = (ap.getX(j) - x) ** 2 + (ap.getY(j) - y) ** 2 + (ap.getZ(j) - z) ** 2;
          const facing = an.getX(j) * nx + an.getY(j) * ny + an.getZ(j) * nz;
          const cost = d * (facing > 0.2 ? 1 : 9); // a point facing the other way counts as three times as far
          if (cost < bd) { bd = cost; best = j; }
        }
      }
    }
    if (best < 0) { far++; continue; }
    out[i] = ids[best];
    const d = Math.hypot(ap.getX(best) - x, ap.getY(best) - y, ap.getZ(best) - z); sum += d; if (d > max) max = d;
  }
  let s = ''; for (let i = 0; i < out.length; i += 0x8000) s += String.fromCharCode.apply(null, out.subarray(i, i + 0x8000));
  return { sex, count: out.length, base64: btoa(s), mean: sum / out.length, max, far };
}
