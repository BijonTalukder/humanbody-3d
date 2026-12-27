// After a body is exported again (blender/all.sh <sex>): its group map, its muscle fit and its muscle paint are made again,
// in that order, since each needs the one before. tools/bake-fit.mjs has to be running (it writes the fit and paint files).
//   node tools/slider-checks/cdp.mjs tools/rebake/all.mjs <sex>
import { writeFile } from 'node:fs/promises';
import { open, bad } from '../slider-checks/lib.mjs';
export default async (page, [sex = 'female']) => {
  await page.load(`http://localhost:5183/newbody.html?sex=${sex}`);
  const t = await page.eval(`(async () => { for (let i = 0; i < 200 && !window.__t; i++) await new Promise((r) => setTimeout(r, 100));
    const src = (await import('/blender/transfer.js?raw')).default; const fn = (0, eval)('(' + src.slice(src.indexOf('async (sex)')) + ')'); return fn('${sex}'); })()`);
  await writeFile(new URL(`../../public/models/new/${sex}.groups.bin`, import.meta.url), Buffer.from(t.base64, 'base64'));
  await page.load('http://localhost:5183/');
  await open(page, sex);
  const fit = await page.eval(`import('http://localhost:5184/tools/fit-dev.js?t=' + Date.now()).then((dev) => dev.bake(window.__h3d, '${sex}'))`);
  await open(page, sex);
  const paint = await page.eval(`import('http://localhost:5184/tools/paint-dev.js?t=' + Date.now()).then((dev) => dev.bake(window.__h3d, '${sex}'))`);
  return { groups: { count: t.count, meanMm: +(t.mean * 1000).toFixed(2), maxMm: +(t.max * 1000).toFixed(1), unmatched: t.far },
    fit: { outside: fit.outside, over0_5mm: fit.outsideOver0_5mm, worstMm: fit.worstMm, fitMs: fit.fitMs }, paint: paint && { ...paint, largest40: undefined }, log: bad(page.log) };
};
