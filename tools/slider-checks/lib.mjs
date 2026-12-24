// Shared by the checks: brings the app to the body of a sex, sets the camera, waits for frames.
export async function open(page, sex, { w = 1440, h = 900, mobile = false, reload = true, scale = 1 } = {}) {
  await page.size(w, h, mobile, scale);
  if (reload) await page.load();
  await page.eval(`document.querySelector('[data-sex=${sex}]').click()`);
  await page.eval(`new Promise((ok) => { const t = setInterval(() => { if (window.__h3d?.ready && window.__h3d.sex === '${sex}' && window.__h3d.body) { clearInterval(t); ok(); } }, 50); })`);
  await page.eval(`(window.__h3d.hold = { time: 0, idle: 0 }, window.__h3d.tween.active = false, 1)`);
}
/** Camera looking at (x, y, z) from the angle `yaw` round the figure (0: front), `d` metres away, `up` radians above. */
export const look = (page, [x, y, z, yaw, d, up = 0]) => page.eval(`(() => { const h = window.__h3d; h.tween.active = false;
  h.controls.target.set(${x}, ${y}, ${z});
  h.camera.position.set(${x} + Math.sin(${yaw}) * Math.cos(${up}) * ${d}, ${y} + Math.sin(${up}) * ${d}, ${z} + Math.cos(${yaw}) * Math.cos(${up}) * ${d});
  h.controls.update(); return new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(1)))); })()`);
export const skin = (page, v) => page.eval(`window.__h3d.skinOpacity(${v}).then(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(1)))))`);
export const bad = (log) => log.filter((l) => !/^\[vite\]/.test(l.text) && l.type !== 'debug');
