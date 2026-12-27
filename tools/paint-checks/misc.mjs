// Odd paths. Arguments: sex.
//   alias: the whole figure at two nearly equal distances, as png (a striation that shimmers shows as a large difference)
//   wrong: the other sex's paint put on this body is refused (an error is logged, the skin stays plain)
//   debug: __h3d.fittedDebug(true) shows the fitted pieces under a see-through skin as before; off again brings the paint back
//   gpu:   ms per frame with a 1-pixel read-back after every render (which waits for the GPU), slider 1 and 0, far and close
import { open, look, bad } from '../slider-checks/lib.mjs';
import { slider } from './lib.mjs';
export default async (page, [sex = 'male']) => {
  const o = {}, other = sex === 'male' ? 'female' : 'male';
  await open(page, sex);
  await slider(page, 0);
  for (const d of [3.5, 3.52]) { await look(page, [0, 0.88, 0, 0, d]); await page.shot(`blender/out/paint/reg/alias-${sex}-${d}.png`); }
  const gpu = (v, cam) => page.eval(`window.__h3d.skinOpacity(${v}).then(() => { const h = window.__h3d, gl = h.renderer.getContext(), px = new Uint8Array(4), ts = [];
    for (let i = 0; i < 80; i++) { const a = (i / 80) * Math.PI * 2; h.camera.position.set(Math.sin(a) * ${cam[0]}, ${cam[1]}, Math.cos(a) * ${cam[0]}); h.controls.target.set(0, ${cam[2]}, 0); h.controls.update();
      const t = performance.now(); h.renderer.render(h.scene, h.camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); ts.push(performance.now() - t); }
    ts.sort((a, b) => a - b); return { median: +ts[40].toFixed(2), p95: +ts[76].toFixed(2) }; })`);
  for (const [name, w, h, dpr] of [['desktop', 1440, 900, 1], ['phone', 390, 844, 3]]) {
    await page.size(w, h, dpr > 1, dpr); await page.wait(300);
    o['gpu ' + name] = { far1: await gpu(1, [3.4, 1, 0.9]), far0: await gpu(0, [3.4, 1, 0.9]), close1: await gpu(1, [0.9, 1.3, 1.25]), close0: await gpu(0, [0.9, 1.3, 1.25]) };
  }
  await page.size(1440, 900, false, 1); await page.wait(300);
  const before = page.log.length;
  o.wrong = await page.eval(`fetch('/models/new/${other}.paint.bin').then((r) => r.arrayBuffer()).then((b) => { const h = window.__h3d, ok = h.body.setPaint(b); return { accepted: ok, uPaint: h.body.uniforms.uPaint.value, muscleAt: h.muscleAt(innerWidth / 2, innerHeight / 2) }; })`);
  await slider(page, 0); await look(page, [0, 0.88, 0, 0, 3.5]); await page.shot(`blender/out/paint/reg/wrong-paint-${sex}.png`);
  o.wrongLogged = page.log.slice(before).map((l) => l.text.split('\n')[0]); page.log.length = before;
  o.right = await page.eval(`fetch('/models/new/${sex}.paint.bin').then((r) => r.arrayBuffer()).then((b) => window.__h3d.body.setPaint(b))`);
  await slider(page, 0.5);
  o.debugOn = await page.eval(`window.__h3d.fittedDebug(true).then((g) => { const h = window.__h3d; h.renderer.render(h.scene, h.camera); return { pieces: g && g.userData.pieces, calls: h.renderer.info.render.calls, uMuscle: h.bodyUniforms.uMuscle.value, transparent: h.body.mesh.material.transparent }; })`);
  await look(page, [0, 0.88, 0, 0, 3.5]); await page.shot(`blender/out/paint/reg/fitted-debug-${sex}.jpeg`);
  o.debugOff = await page.eval(`window.__h3d.fittedDebug(false).then(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))).then(() => { const h = window.__h3d; h.renderer.render(h.scene, h.camera); return { calls: h.renderer.info.render.calls, uMuscle: h.bodyUniforms.uMuscle.value, transparent: h.body.mesh.material.transparent, fitVisible: h.scene.children.filter((c) => /^fit-/.test(c.name) && c.visible).length }; })`);
  await slider(page, 1);
  o.log = bad(page.log);
  return o;
};
