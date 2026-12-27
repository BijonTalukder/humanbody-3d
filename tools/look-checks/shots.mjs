// Screenshots for the look of the fitted muscles. Arguments: sex, set ('full' | 'close' | 'skin'), prefix of the files' names.
// Written to blender/out/look/<prefix><sex>-<view>-<value>.jpeg
import { open, look, skin, bad } from '../slider-checks/lib.mjs';
export default async (page, [sex = 'male', set = 'full', prefix = '']) => {
  await open(page, sex);
  const L = await page.eval(`import('/src/bodies.js').then((m) => m.BODIES['${sex}'].landmarks)`);
  const PI = Math.PI, T = L.trunk, K = L.K, H = L.H, S = L.S;
  const full = { front: [0, 0.88, 0, 0, 3.5], back: [0, 0.88, 0, PI, 3.5], side: [0, 0.88, 0, PI / 2, 3.5] };
  const sets = {
    full: { values: [0, 0.35], views: full },
    skin: { values: [1], views: { ...full, head: [0, L.chin + 0.08, 0, 0.3, 0.8], chest: [0, T[2] + 0.05, 0, 0.3, 1.2] } },
    close: { values: [0], views: sex === 'male' ? {
        chest: [S[0] * 0.5, T[3] - 0.06, 0, 0.35, 1.0], abs: [0, (T[1] + T[2]) / 2 + 0.03, 0, 0.3, 0.95], absside: [0, (T[1] + T[2]) / 2 + 0.03, 0, 1.1, 0.95],
        backup: [0, T[3] - 0.08, 0, PI - 0.3, 1.1], backlow: [0, T[1] + 0.05, 0, PI + 0.3, 1.0],
        thigh: [K[0], K[1] + 0.2, 0, 0.35, 1.1], thighside: [K[0], K[1] + 0.22, 0, 1.45, 1.2], calf: [K[0], K[1] - 0.2, 0, PI - 0.3, 0.95], knee: [K[0], K[1], 0, 0.2, 0.6],
      } : {
        thighhip: [K[0], (K[1] + H[1]) / 2 + 0.05, 0, 0.6, 1.3], hipside: [H[0], H[1] - 0.12, 0, 1.4, 1.2], backup: [0, T[3] - 0.1, 0, PI - 0.3, 1.15], backlow: [0, T[1], 0, PI + 0.3, 1.1], knee: [K[0], K[1], 0, 0.2, 0.7],
      } },
  }[set];
  const out = [];
  for (const v of sets.values) {
    await skin(page, v);
    for (const name in sets.views) {
      await look(page, sets.views[name]);
      out.push(await page.shot(`blender/out/look/${prefix}${sex}-${name}-${String(v).replace('.', '')}.jpeg`));
    }
  }
  return { out, log: bad(page.log) };
};
