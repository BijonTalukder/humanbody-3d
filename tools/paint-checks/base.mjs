// Skin as it is with the slider at "Skin" (png, to compare pixel by pixel). Arguments: sex, prefix ('before' | 'after').
import { open, look, skin, bad } from '../slider-checks/lib.mjs';
export default async (page, [sex = 'male', prefix = 'before']) => {
  await open(page, sex);
  await skin(page, 1);
  const PI = Math.PI, views = { front: [0, 0.88, 0, 0, 3.5], back: [0, 0.88, 0, PI, 3.5], side: [0, 0.88, 0, PI / 2, 3.5], chest: [0, 1.3, 0, 0.3, 1.2], legs: [0, 0.5, 0, 2.6, 1.4] };
  const out = [];
  for (const name in views) { await look(page, views[name]); out.push(await page.shot(`blender/out/paint/reg/${prefix}-${sex}-${name}.png`)); }
  const info = await page.eval(`(() => { const h = window.__h3d, g = h.body.mesh.geometry; h.renderer.render(h.scene, h.camera); return { calls: h.renderer.info.render.calls, verts: g.attributes.position.count, attrs: Object.keys(g.attributes), index: g.index.count }; })()`);
  return { out, info, log: bad(page.log) };
};
