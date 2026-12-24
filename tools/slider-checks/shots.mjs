// Screenshots of the body with the skin at several values. Arguments: sex, set ('full' | 'close'), values (comma separated).
// Written to blender/out/slider/<sex>-<view>-<value>.jpeg
import { open, look, skin, bad } from './lib.mjs';
export default async (page, [sex = 'male', set = 'full', values = '1,0.65,0.35,0']) => {
  await open(page, sex);
  const L = await page.eval(`import('/src/bodies.js').then((m) => m.BODIES['${sex}'].landmarks)`);
  const PI = Math.PI, W = L.W, A = L.A;
  const views = set === 'full'
    ? { front: [0, 0.88, 0, 0, 3.5], back: [0, 0.88, 0, PI, 3.5], side: [0, 0.88, 0, PI / 2, 3.5] }
    : { neck: [0, L.chin - 0.04, 0, 0.45, 0.75], neckback: [0, L.chin - 0.04, 0, PI - 0.5, 0.75], wrist: [W[0], W[1] - 0.03, W[2], 0.5, 0.6], wristback: [W[0], W[1] - 0.03, W[2], PI - 0.4, 0.6],
        ankle: [0, A[1] + 0.07, 0, 0.5, 0.9, 0.25], ankleback: [0, A[1] + 0.07, 0, PI - 0.5, 0.9, 0.25] };
  const out = [];
  for (const v of values.split(',')) {
    await skin(page, +v);
    for (const name in views) {
      await look(page, views[name]);
      out.push(await page.shot(`blender/out/slider/${sex}-${name}-${v.replace('.', '')}.jpeg`));
    }
  }
  const pieces = await page.eval(`window.__h3d.fits['${sex}']?.then((g) => g && g.userData.pieces)`);
  return { out, pieces, log: bad(page.log) };
};
