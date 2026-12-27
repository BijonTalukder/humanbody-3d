// One screenshot (png or jpeg), optionally after setting the look live. Arguments: sex, value, "x,y,z,yaw,d,up", file, [js run in the page first]
import { open, look, skin, bad } from '../slider-checks/lib.mjs';
export default async (page, [sex, v, view, file, js]) => {
  await page.size(1440, 900);
  if (!(await page.eval(`!!(window.__h3d?.ready && window.__h3d.sex === '${sex}' && window.__h3d.view === 'body')`))) await open(page, sex);
  await skin(page, +v);
  if (js) await page.eval(`window.__h3d.fits['${sex}'].then((g) => { const h = window.__h3d, L = h.fitLook, m = g.userData.material; ${js}; return 1; })`);
  await look(page, view.split(',').map(Number));
  return { file: await page.shot(file), ms: await page.eval(`window.__h3d.fits['${sex}'].then((g) => g.userData.ms)`), log: bad(page.log) };
};
