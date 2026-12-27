// The pick hooks: what muscleAt gives at points of the window, and one muscle lit. Arguments: sex, view, "px,py px,py ...", [file, index of the point to light, whole (0|1), slider]
import { at, look, slider, views, bad } from './lib.mjs';
export default async (page, [sex, view, pts, file, light = 0, whole = 0, v = 0]) => {
  const L = await at(page, sex);
  await slider(page, +v); await look(page, views(L)[view] || view.split(',').map(Number));
  const P = pts.split(' ').map((p) => p.split(',').map(Number));
  const got = await page.eval(`${JSON.stringify(P)}.map(([x, y]) => { const t = performance.now(), m = window.__h3d.muscleAt(x, y); return [x + ',' + y, m && (m.id + ' ' + m.title + (m.part ? ' / ' + m.part : '') + ' ' + m.side + ' [' + m.kind + ']'), +(performance.now() - t).toFixed(2)]; })`);
  let lit = null;
  if (file) {
    lit = await page.eval(`(() => { const h = window.__h3d, m = h.muscleAt(${P[+light][0]}, ${P[+light][1]}); const t = performance.now(); const r = m && h.lightMuscle(m.id, ${+whole ? 'true' : 'false'}); return { r, ms: +(performance.now() - t).toFixed(2) }; })()`);
    await look(page, views(L)[view] || view.split(',').map(Number));
    await page.shot(file);
    await page.eval(`window.__h3d.lightMuscle(null)`);
  }
  return { got, lit, log: bad(page.log) };
};
