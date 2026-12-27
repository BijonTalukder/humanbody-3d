// The dots of a group's muscles winding in to its pin: pictures at moments of it. Arguments: sex, group, view, file prefix
import { at, look, slider, views, bad } from './lib.mjs';
export default async (page, [sex, group, view, prefix, side = 0]) => {
  const L = await at(page, sex, { reload: true }); const V = views(L);
  await slider(page, 1); await look(page, V[view]);
  await page.eval(`(window.__h3d.selectGroup('${group}', ${side}, null, false), 1)`);
  const names = await page.eval(`[...document.querySelectorAll('.g-dot span')].map((e) => e.textContent)`);
  const out = [];
  for (const ms of [1100, 1900, 2250]) { await page.wait(ms - (out.length ? [1100, 1900][out.length - 1] : 0)); out.push(await page.shot(`${prefix}-${ms}.jpeg`)); }
  await page.wait(1200);
  return { names, left: await page.eval(`document.querySelectorAll('.g-dot').length`), out, log: bad(page.log) };
};
