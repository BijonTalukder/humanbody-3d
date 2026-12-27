// The pictures of the muscle paint. Arguments: sex, set ('full' | 'close' | 'phone' | 'maps'), [prefix]
// Written to blender/out/paint/<prefix><sex>-<view>-<value>.jpeg ('maps' needs a bake made in this page: run bake.mjs first)
import { at, look, slider, views, bad } from './lib.mjs';
export default async (page, [sex = 'male', set = 'full', prefix = '']) => {
  const phone = set === 'phone';
  const L = await at(page, sex, phone ? { w: 390, h: 844, mobile: true, scale: 3 } : {});
  const V = views(L), out = [], PI = Math.PI;
  const shot = async (name, v) => { await look(page, V[name] || name); out.push(await page.shot(`blender/out/paint/${prefix}${sex}-${name}-${String(v).replace('.', '')}.jpeg`)); };
  if (set === 'full') for (const v of [0, 0.5, 1]) { await slider(page, v); for (const name of ['front', 'back', 'side']) await shot(name, v); }
  else if (set === 'close') { await slider(page, 0); for (const name of ['target', 'chest', 'abs', 'absside', 'backup', 'backlow', 'arm', 'armback', 'thigh', 'thighside', 'knee', 'calf', 'glutes']) await shot(name, 0); }
  else if (phone) { V.front = [0, 0.88, 0, 0, 5.4]; for (const v of [0, 0.5]) { await slider(page, v); await shot('front', v); } }
  else if (set === 'maps') {
    const dev = `import('http://localhost:5184/tools/paint-dev.js')`;
    for (const what of ['muscle', 'id', 'fibre', 'tendon']) {
      await page.eval(`${dev}.then((d) => { d.show(window.__h3d, '${what}'); return 1; })`);
      for (const name of what === 'fibre' ? ['upper', 'upperback', 'thigh', 'calf', 'glutes', 'arm'] : ['front', 'back']) { await look(page, V[name]); out.push(await page.shot(`blender/out/paint/${prefix}${sex}-map-${what}-${name}.png`)); }
    }
    await page.eval(`${dev}.then((d) => { d.show(window.__h3d, null); return 1; })`);
  }
  if (phone) await page.size(1440, 900);
  return { out, log: bad(page.log) };
};
