// What the mask of the skin is made from: where the body ends at the neck, where the head's skin begins, the
// renderer in use. Arguments: sex.
export default async (page, [sex = 'male']) => {
  await page.size(1440, 900);
  await page.load();
  await page.eval(`document.querySelector('[data-sex=${sex}]').click()`);
  await page.eval(`new Promise((ok) => { const t = setInterval(() => { if (window.__h3d?.ready) { clearInterval(t); ok(); } }, 50); })`);
  return { log: page.log, info: await page.eval(`(() => {
    const h = window.__h3d, b = h.body, gl = h.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const out = { gpu: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '?', verts: b.mesh.geometry.attributes.position.count };
    b.mesh.geometry.computeBoundingBox(); const bb = b.mesh.geometry.boundingBox;
    out.body = [bb.min.toArray().map((v) => +v.toFixed(3)), bb.max.toArray().map((v) => +v.toFixed(3))];
    // the body's upper rim: by slices of x, the highest point near the middle
    const p = b.mesh.geometry.attributes.position; let top = [];
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < 0.09 && p.getY(i) > bb.max.y - 0.1) top.push([p.getX(i), p.getY(i), p.getZ(i)]);
    out.topN = top.length; out.topZ = [Math.min(...top.map((t) => t[2])), Math.max(...top.map((t) => t[2]))].map((v) => +v.toFixed(3));
    out.head = b.head.children.map((o) => { o.geometry.computeBoundingBox(); const g = o.geometry, q = g.attributes.position, bl = g.attributes._blend; let lowF = 9, lowB = 9, blendTop = -9, blend0 = 9;
      for (let i = 0; i < q.count; i++) { const y = q.getY(i); if (q.getZ(i) > 0) lowF = Math.min(lowF, y); else lowB = Math.min(lowB, y); if (bl) { if (bl.getX(i) > 0.5) blendTop = Math.max(blendTop, y); if (bl.getX(i) < 0.02) blend0 = Math.min(blend0, y); } }
      return { name: o.name, mat: o.material.name, n: q.count, min: g.boundingBox.min.toArray().map((v) => +v.toFixed(3)), max: g.boundingBox.max.toArray().map((v) => +v.toFixed(3)), lowF: +lowF.toFixed(3), lowB: +lowB.toFixed(3), blendTop: +blendTop.toFixed(3), blend0: +blend0.toFixed(3) }; });
    return out; })()`) };
};
