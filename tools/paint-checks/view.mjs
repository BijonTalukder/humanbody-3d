// One picture of the body. Arguments: sex, what, view, file, [js run in the page first], [w, h]
//   what: a slider value (0: muscles ... 1: skin), or a false-colour map of the bake that was just made in this page
//         (tools/paint-dev.js: show): id | raw | muscle | fibre | dist | tendon | u
//   view: a name of lib.mjs: views, or "x,y,z,yaw,d,up"
import { at, look, slider, views, bad } from './lib.mjs';
export default async (page, [sex, what, view, file, js = '', w = 1440, h = 900]) => {
  const L = await at(page, sex, { w: +w, h: +h });
  const V = views(L);
  const dev = `import('http://localhost:5184/tools/paint-dev.js')`;
  if (isNaN(+what)) await page.eval(`${dev}.then((d) => { d.show(window.__h3d, '${what}'); return 1; })`);
  else { await page.eval(`window.__paint ? ${dev}.then((d) => { d.show(window.__h3d, null); return 1; }) : 1`); await slider(page, +what); }
  if (js) await page.eval(`(() => { const h = window.__h3d, U = h.bodyUniforms; ${js}; return 1; })()`);
  const out = [];
  for (const name of view.split('+')) { await look(page, V[name] || name.split(',').map(Number)); out.push(await page.shot(view.includes('+') ? file.replace('*', name) : file)); }
  return { out, log: bad(page.log) };
};
