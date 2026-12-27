// The muscle look at moments of the idle motion (the paint rides on the skin: nothing can poke through). Arguments: sex, value
import { at, look, slider, views, bad } from './lib.mjs';
export default async (page, [sex = 'male', v = 0]) => {
  const L = await at(page, sex); await slider(page, +v); const out = [];
  for (const t of [1, 4.3]) { await page.eval(`(window.__h3d.hold = { time: ${t}, idle: 1 }, 1)`); await look(page, views(L).upper); out.push(await page.shot(`blender/out/paint/idle-${sex}-t${t}.jpeg`)); }
  const moved = await page.eval(`(() => { const h = window.__h3d; return h.muscleAt(innerWidth / 2 - 60, innerHeight / 2); })()`);
  await page.eval(`(window.__h3d.hold = { time: 0, idle: 0 }, 1)`);
  return { out, muscleAtWhileMoving: moved, log: bad(page.log) };
};
