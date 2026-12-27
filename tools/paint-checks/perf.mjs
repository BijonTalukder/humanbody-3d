// Frame time over a full turn at the slider's 1, 0.5 and 0, draw calls, and what the paint costs at load.
// Arguments: sex, [width, height, pixel ratio].  render+finish: one renderer.render() and gl.finish(); raf: the app's own frames.
import { open, bad } from '../slider-checks/lib.mjs';
import { slider } from './lib.mjs';
export default async (page, [sex = 'male', w = 1440, h = 900, dpr = 1]) => {
  await open(page, sex, { w: +w, h: +h, mobile: +dpr > 1, scale: +dpr });
  const o = { sex, size: [w, h, dpr], gpu: await page.eval(`(() => { const gl = window.__h3d.renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?'; })()`),
    buffer: await page.eval(`(() => { const gl = window.__h3d.renderer.getContext(); return [gl.drawingBufferWidth, gl.drawingBufferHeight]; })()`) };
  await page.eval(`window.__h3d.hold = null`);
  const turn = (n) => page.eval(`(async () => { const h = window.__h3d, gl = h.renderer.getContext(), ts = [];
    for (let i = 0; i < ${n}; i++) { const a = (i / ${n}) * Math.PI * 2; h.camera.position.set(Math.sin(a) * 3.4, 1.0, Math.cos(a) * 3.4); h.controls.target.set(0, 0.9, 0); h.controls.update();
      const t = performance.now(); h.renderer.render(h.scene, h.camera); gl.finish(); ts.push(performance.now() - t); }
    ts.sort((a, b) => a - b); const info = h.renderer.info.render;
    return { mean: +(ts.reduce((a, b) => a + b, 0) / ts.length).toFixed(2), median: +ts[ts.length >> 1].toFixed(2), p95: +ts[Math.floor(ts.length * 0.95)].toFixed(2), calls: info.calls, triangles: info.triangles }; })()`);
  const raf = (n) => page.eval(`new Promise((ok) => { const h = window.__h3d, ts = []; let last = 0, i = 0; h.tween.active = false;
    const f = (t) => { const a = (i / ${n}) * Math.PI * 2; h.camera.position.set(Math.sin(a) * 3.4, 1.0, Math.cos(a) * 3.4); h.controls.target.set(0, 0.9, 0);
      if (last) ts.push(t - last); last = t; if (++i < ${n}) requestAnimationFrame(f); else { ts.sort((a, b) => a - b); ok({ mean: +(ts.reduce((a, b) => a + b, 0) / ts.length).toFixed(2), p95: +ts[Math.floor(ts.length * 0.95)].toFixed(2), fps: +(1000 / (ts.reduce((a, b) => a + b, 0) / ts.length)).toFixed(1) }); } };
    requestAnimationFrame(f); })`);
  for (const v of [1, 0.5, 0]) { await slider(page, v); await turn(30); o['slider' + v] = { 'render+finish ms': await turn(180), 'raf ms': await raf(180) }; }
  // close up, where the fibres are drawn in full
  await page.eval(`(() => { const h = window.__h3d; h.hold = { time: 0, idle: 0 }; })()`);
  o.closeUp0 = await page.eval(`(async () => { const h = window.__h3d, gl = h.renderer.getContext(), ts = [];
    for (let i = 0; i < 120; i++) { const a = (i / 120) * Math.PI * 2; h.camera.position.set(Math.sin(a) * 0.9, 1.3, Math.cos(a) * 0.9); h.controls.target.set(0, 1.25, 0); h.controls.update();
      const t = performance.now(); h.renderer.render(h.scene, h.camera); gl.finish(); ts.push(performance.now() - t); }
    ts.sort((a, b) => a - b); return { mean: +(ts.reduce((a, b) => a + b, 0) / ts.length).toFixed(2), p95: +ts[Math.floor(ts.length * 0.95)].toFixed(2) }; })()`);
  await slider(page, 1);
  o.load = await page.eval(`(async () => { const h = window.__h3d, r = {}; let t = performance.now();
    const buf = await fetch('/models/new/${sex}.paint.bin', { cache: 'no-store' }).then((x) => x.arrayBuffer()); r.fetchMs = +(performance.now() - t).toFixed(1); r.bytes = buf.byteLength;
    const ts = []; for (let k = 0; k < 5; k++) { t = performance.now(); h.body.setPaint(buf.slice(0)); ts.push(+(performance.now() - t).toFixed(1)); } r.decodeAndFillMs = ts;
    t = performance.now(); h.lightMuscle(h.body.paint.id.find((x) => x > 0), true); r.lightMuscleMs = +(performance.now() - t).toFixed(2); h.lightMuscle(null); return r; })()`);
  await page.size(1440, 900, false, 1);
  o.log = bad(page.log);
  return o;
};
