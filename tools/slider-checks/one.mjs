// One screenshot, no reload unless asked. Arguments: sex, value, "x,y,z,yaw,d,up", file, [reload]
import { open, look, skin, bad } from './lib.mjs';
export default async (page, [sex, v, view, file, reload]) => {
  if (reload || !(await page.eval(`window.__h3d?.ready && window.__h3d.sex === '${sex}' && window.__h3d.view === 'body'`))) await open(page, sex);
  await skin(page, +v);
  await look(page, view.split(',').map(Number));
  return { file: await page.shot(file), log: bad(page.log) };
};
