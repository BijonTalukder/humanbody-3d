// A second tap inside the chosen group picks the one muscle under the pointer. Arguments: sex, group, view, x, y (CSS pixels), file
import { at, look, slider, views, bad } from './lib.mjs';
export default async (page, [sex, group, view, x, y, file]) => {
  const L = await at(page, sex, { reload: true }); const V = views(L);
  await slider(page, 1);
  await page.eval(`(window.__h3d.selectGroup('${group}', 0, null, false), 1)`);
  await look(page, V[view]); await page.wait(300);
  const tap = async () => { await page.mouse('mousePressed', +x, +y); await page.mouse('mouseReleased', +x, +y); await page.wait(500); await look(page, V[view]); await page.wait(200); };
  const read = () => page.eval(`({ kind: document.querySelector('#p-kind').textContent, title: document.querySelector('#p-title').textContent, sub: document.querySelector('#p-sub').textContent, about: document.querySelector('#p-about').textContent, note: document.querySelector('#w-note').textContent, head: document.querySelector('#w-head').textContent, rows: document.querySelectorAll('#w-list .ex').length, first: document.querySelector('#w-list .ex b')?.textContent })`);
  await tap(); const one = await read(); const shot = await page.shot(file);
  await tap(); const again = await read();
  return { one, again: { kind: again.kind, title: again.title }, shot, log: bad(page.log) };
};
