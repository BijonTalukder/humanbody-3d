// The see-through skin at moments of the idle motion (arms swinging, breathing, head turning). Arguments: sex, value.
import { open, look, skin, bad } from './lib.mjs';
export default async (page, [sex = 'male', v = '0.35']) => {
  await open(page, sex);
  const L = await page.eval(`import('/src/bodies.js').then((m) => m.BODIES['${sex}'].landmarks)`);
  await skin(page, +v);
  const out = [], views = { upper: [0, 1.25, 0, 0.35, 1.5], neck: [0, L.chin - 0.04, 0, -0.6, 0.7], wrist: [L.W[0], L.W[1], L.W[2], 0.9, 0.6], back: [0, 1.25, 0, Math.PI - 0.4, 1.5] };
  for (const time of [1.0, 2.6, 4.3, 7.9]) {
    await page.eval(`(window.__h3d.hold = { time: ${time}, idle: 1 }, 1)`);
    for (const name in views) { await look(page, views[name]); out.push(await page.shot(`blender/out/slider/${sex}-idle-${name}-t${time}-${v.replace('.', '')}.jpeg`)); }
  }
  await page.eval(`(window.__h3d.hold = { time: 0, idle: 0 }, 1)`);
  return { out, log: bad(page.log) };
};
