// Frame time while orbiting, with the skin solid and half see-through. Arguments: sex, [width, height, pixel ratio].
// render+finish: the time of one renderer.render() and gl.finish() (CPU and GPU), over a full turn.
// raf: the gaps between the app's own frames while the camera turns (limited to the display's rate).
import { open, look, skin, bad } from './lib.mjs';
export default async (page, [sex = 'male', w = 1440, h = 900, dpr = 1]) => {
  await open(page, sex, { w: +w, h: +h, mobile: +dpr > 1, scale: +dpr });
  const o = { sex, size: [w, h, dpr], gpu: await page.eval(`(() => { const gl = window.__h3d.renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?'; })()`),
    buffer: await page.eval(`(() => { const gl = window.__h3d.renderer.getContext(); return [gl.drawingBufferWidth, gl.drawingBufferHeight]; })()`) };
  await page.eval(`window.__h3d.hold = null`);
  const turn = (n) => page.eval(`(async () => { const h = window.__h3d, gl = h.renderer.getContext(), ts = [];
    for (let i = 0; i < ${n}; i++) { const a = (i / ${n}) * Math.PI * 2; h.camera.position.set(Math.sin(a) * 3.4, 1.0, Math.cos(a) * 3.4); h.controls.target.set(0, 0.9, 0); h.controls.update();
      const t = performance.now(); h.renderer.render(h.scene, h.camera); gl.finish(); ts.push(performance.now() - t); }
    ts.sort((a, b) => a - b); const info = h.renderer.info.render;
    return { mean: +(ts.reduce((a, b) => a + b, 0) / ts.length).toFixed(2), median: +ts[ts.length >> 1].toFixed(2), p95: +ts[Math.floor(ts.length * 0.95)].toFixed(2), max: +ts[ts.length - 1].toFixed(2), calls: info.calls, triangles: info.triangles }; })()`);
  const raf = (n) => page.eval(`new Promise((ok) => { const h = window.__h3d, ts = []; let last = 0, i = 0; h.tween.active = false;
    const f = (t) => { const a = (i / ${n}) * Math.PI * 2; h.camera.position.set(Math.sin(a) * 3.4, 1.0, Math.cos(a) * 3.4); h.controls.target.set(0, 0.9, 0);
      if (last) ts.push(t - last); last = t; if (++i < ${n}) requestAnimationFrame(f); else { ts.sort((a, b) => a - b); ok({ mean: +(ts.reduce((a, b) => a + b, 0) / ts.length).toFixed(2), p95: +ts[Math.floor(ts.length * 0.95)].toFixed(2), max: +ts[ts.length - 1].toFixed(2), fps: +(1000 / (ts.reduce((a, b) => a + b, 0) / ts.length)).toFixed(1) }); } };
    requestAnimationFrame(f); })`);
  for (const v of [1, 0.5, 0]) {
    await skin(page, v); await turn(30);
    o['skin' + v] = { 'render+finish ms': await turn(180), 'raf ms': await raf(180) };
  }
  // what of that is the muscles: the same see-through skin (depth and colour pass) with the fitted figure hidden
  await skin(page, 0.5); await page.eval(`window.__h3d.fits['${sex}'].then((g) => { g.visible = false; })`);
  o['skin0.5, muscles hidden'] = { 'render+finish ms': await turn(180), 'raf ms': await raf(180) };
  await skin(page, 1);
  // what the mask costs at load: the skin's vertices, and the fitted figure built with and without it
  o.loadMs = await page.eval(`(async () => { const h = window.__h3d, b = h.body, p = b.mesh.geometry.attributes.position, r = {};
    let t = performance.now(); for (let i = 0; i < p.count; i++) b.fadeAt(p.getX(i), p.getY(i), p.getZ(i)); r.skinMask = +(performance.now() - t).toFixed(1); r.skinVerts = p.count;
    const buf = await fetch('/models/new/${sex}.fit.bin').then((x) => x.arrayBuffer()); r.fitVerts = (buf.byteLength - 28) / 8 | 0;
    const f = b.fadeAt; const run = async (fn) => { b.fadeAt = fn; const t = performance.now(); await h.setFitted('${sex}', buf.slice(0)); return +(performance.now() - t).toFixed(1); };
    await run(f); r.fittedWithMask = [await run(f), await run(f)]; r.fittedWithout = [await run(null), await run(null)]; await run(f); return r; })()`);
  o.log = bad(page.log);
  return o;
};
