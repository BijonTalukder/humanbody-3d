// Regression of the app with the painted skin, by real pointer and touch events. Arguments: sex.
// Writes blender/out/paint/ui-*.png and returns what was measured: the slider drives uMuscle, nothing is loaded on
// the first drag, no fitted figure is in the scene, group click, panel, chip, tone and the Muscles view are as before.
import { open, look, skin, bad } from '../slider-checks/lib.mjs';
const OUT = 'blender/out/paint/';
export default async (page, [sex = 'male']) => {
  const o = { sex };
  const state = () => page.eval(`(() => { const h = window.__h3d, el = document.getElementById('skin-slider'), r = el.getBoundingClientRect(), p = document.getElementById('panel'), pr = p.getBoundingClientRect();
    return { v: +el.style.getPropertyValue('--v'), now: el.getAttribute('aria-valuenow'), busy: el.classList.contains('busy'), shown: getComputedStyle(el).display !== 'none' && !el.classList.contains('hidden'),
      rect: [r.left, r.top, r.right, r.bottom].map(Math.round), panel: p.classList.contains('hidden') ? null : [pr.left, pr.top, pr.right, pr.bottom].map(Math.round), title: document.getElementById('p-title').textContent,
      chips: document.getElementById('w-parts').children.length, group: h.group, uSkin: h.bodyUniforms.uSkin.value, uMuscle: +h.bodyUniforms.uMuscle.value.toFixed(3), requests: performance.getEntriesByType('resource').filter((e) => /fit\.bin|muscular\.glb/.test(e.name)).length, transparent: h.body.mesh.material.transparent, fit: h.scene.children.filter((c) => /^fit-/.test(c.name)).map((c) => c.name + ':' + c.visible).join(' ') }; })()`);
  const track = () => page.eval(`(() => { const r = document.querySelector('#skin-slider .ss-track').getBoundingClientRect(); return { x: r.left + r.width / 2, top: r.top, h: r.height }; })()`);
  const at = (id) => page.eval(`(() => { const h = window.__h3d, b = h.body.boxOf('${id}', 1); const p = b.getCenter(new h.THREE.Vector3()); p.z = b.max.z; p.project(h.camera); return [(p.x * 0.5 + 0.5) * innerWidth, (-p.y * 0.5 + 0.5) * innerHeight]; })()`);
  const click = async (x, y) => { await page.mouse('mouseMoved', x, y); await page.mouse('mousePressed', x, y); await page.mouse('mouseReleased', x, y); await page.wait(900); };
  const frames = (n = 3) => page.eval(`new Promise((ok) => { let k = ${n}; const f = () => (--k ? requestAnimationFrame(f) : ok(1)); requestAnimationFrame(f); })`);
  const calls = () => page.eval(`(() => { const h = window.__h3d; h.renderer.render(h.scene, h.camera); return { calls: h.renderer.info.render.calls, tris: h.renderer.info.render.triangles }; })()`);

  // ---- desktop, clean load
  await open(page, sex, { w: 1440, h: 900 });
  await look(page, [0, 0.9, 0, 0, 3.4]);
  o.cleanLoad = bad(page.log).slice();
  o.at1 = await state(); o.calls1 = await calls();
  await page.shot(OUT + `ui-${sex}-desktop-1.png`);
  // group click at 1
  let [x, y] = await at('chest'); await click(x, y);
  o.click1 = await state();
  await page.shot(OUT + `ui-${sex}-desktop-panel-1.png`);
  await page.eval(`document.getElementById('panel-close').click()`); await page.wait(400);
  // first drag of the slider: nothing has to be loaded
  await look(page, [0, 0.9, 0, 0, 3.4]);
  const t = await track();
  await page.mouse('mouseMoved', t.x, t.top); await page.mouse('mousePressed', t.x, t.top);
  await page.mouse('mouseMoved', t.x, t.top + t.h * 0.25, { buttons: 1 });
  o.dragStart = await state(); // not busy, and the muscle look is there at once
  await page.shot(OUT + `ui-${sex}-desktop-loading.png`, { x: 1240, y: 240, width: 200, height: 420 });
  await page.mouse('mouseMoved', t.x, t.top + t.h * 0.5, { buttons: 1 });
  await page.mouse('mouseReleased', t.x, t.top + t.h * 0.5);
  await frames();
  o.at05 = await state(); o.calls05 = await calls();
  o.muscleAtChest = await page.eval(`(() => { const h = window.__h3d, b = h.body.boxOf('chest', 1), p = b.getCenter(new h.THREE.Vector3()); p.z = b.max.z; p.project(h.camera); return h.muscleAt((p.x * 0.5 + 0.5) * innerWidth, (-p.y * 0.5 + 0.5) * innerHeight); })()`);
  await page.shot(OUT + `ui-${sex}-desktop-05.png`);
  // group click at 0.5
  [x, y] = await at('chest'); await click(x, y);
  o.click05 = await state();
  await page.shot(OUT + `ui-${sex}-desktop-panel-05.png`);
  // a sub-part chip
  o.chip = await page.eval(`(() => { const b = document.querySelector('#w-parts button:nth-child(2)'); if (!b) return null; b.click(); return b.textContent; })()`);
  await frames(); await page.shot(OUT + `ui-${sex}-desktop-panel-part-05.png`);
  // the slider is beside the panel and can be dragged there
  const t2 = await track();
  await page.mouse('mouseMoved', t2.x, t2.top + t2.h); await page.mouse('mousePressed', t2.x, t2.top + t2.h); await page.mouse('mouseReleased', t2.x, t2.top + t2.h);
  await frames(); o.at0panel = await state(); o.calls0 = await calls();
  await page.shot(OUT + `ui-${sex}-desktop-panel-0.png`);
  await page.eval(`document.getElementById('panel-close').click()`); await page.wait(400);
  // the app's call keeps the slider in step
  await skin(page, 0.3); o.byCall = await state();
  // tone
  await page.eval(`document.getElementById('btn-tone').click()`); await frames(); o.tone = await page.eval(`document.getElementById('btn-tone').textContent`);
  await look(page, [0, 0.9, 0, 0, 3.4]); await page.shot(OUT + `ui-${sex}-desktop-tone-03.png`);
  await page.eval(`document.getElementById('btn-tone').click(); document.getElementById('btn-tone').click()`);
  // keyboard
  await page.eval(`(() => { const el = document.getElementById('skin-slider'); el.focus(); el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true })); })()`); await frames(); o.keyHome = (await state()).v;
  // muscles view: no slider, no fitted figure
  await page.eval(`window.__h3d.skinOpacity(0.5)`);
  await page.eval(`document.querySelector('#view-seg [data-view=muscles]').click()`);
  await page.eval(`new Promise((ok) => { const t = setInterval(() => { if (window.__h3d.ready && window.__h3d.view === 'muscles') { clearInterval(t); ok(); } }, 50); })`);
  await page.wait(1200); o.musclesView = await state(); await page.shot(OUT + `ui-${sex}-desktop-musclesview.png`);
  await page.eval(`document.querySelector('#view-seg [data-view=body]').click()`);
  await page.eval(`new Promise((ok) => { const t = setInterval(() => { if (window.__h3d.ready && window.__h3d.view === 'body') { clearInterval(t); ok(); } }, 50); })`);
  await page.wait(1200); o.backToBody = await state();

  // ---- phone, by touch
  await page.size(390, 844, true, 2);
  await page.wait(500); await look(page, [0, 0.9, 0, 0, 4.6]);
  await skin(page, 1);
  await page.shot(OUT + `ui-${sex}-phone-1.png`);
  const p = await track();
  await page.touch('touchStart', [{ x: p.x, y: p.top + 2 }]);
  for (let k = 1; k <= 6; k++) await page.touch('touchMove', [{ x: p.x + 3, y: p.top + (p.h * 0.65 * k) / 6 }]);
  await page.touch('touchEnd', []);
  await frames(); o.phoneTouch = await state();
  await page.shot(OUT + `ui-${sex}-phone-035.png`);
  [x, y] = await at('chest');
  await page.touch('touchStart', [{ x, y }]); await page.touch('touchEnd', []); await page.wait(1100);
  o.phoneTap = await state();
  await page.shot(OUT + `ui-${sex}-phone-panel-035.png`);
  const p2 = await track();
  await page.touch('touchStart', [{ x: p2.x, y: p2.top + p2.h * 0.5 }]); await page.touch('touchMove', [{ x: p2.x, y: p2.top + p2.h }]); await page.touch('touchEnd', []);
  await frames(); o.phonePanelDrag = await state();
  await page.shot(OUT + `ui-${sex}-phone-panel-0.png`);
  await page.eval(`document.getElementById('panel-close').click()`);
  await page.size(1440, 900, false, 1);
  o.log = bad(page.log);
  return o;
};
