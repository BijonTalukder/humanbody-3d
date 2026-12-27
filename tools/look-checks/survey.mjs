// Lists the fitted pieces: kind, material name in the model, vertices, how many of them are unique places, where they are.
import { open, skin, bad } from '../slider-checks/lib.mjs';
export default async (page, [sex = 'male']) => {
  await open(page, sex);
  await skin(page, 0);
  return page.eval(`window.__h3d.fits['${sex}'].then((g) => { const out = [];
    for (const m of g.children) { const p = m.geometry.attributes.position, seen = new Set();
      for (let i = 0; i < p.count; i++) seen.add(p.array[i*3] + ',' + p.array[i*3+1] + ',' + p.array[i*3+2]);
      m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox.clone().applyMatrix4(m.matrix);
      out.push([m.name, m.userData.rec.kind, m.userData.under ? 'U' : '', p.count, seen.size, m.geometry.index.count / 3, +b.min.y.toFixed(2), +b.max.y.toFixed(2), +((b.max.x-b.min.x)*(b.max.y-b.min.y)).toFixed(3)].join('|')); }
    return out; })`);
};
