// Changing the body with the skin faded: the other body's skin is solid until its muscles are there, then fades.
import { open, look, skin, bad } from './lib.mjs';
export default async (page) => {
  const o = {};
  const st = () => page.eval(`(() => { const h = window.__h3d, el = document.getElementById('skin-slider'); return { sex: h.sex, v: +el.style.getPropertyValue('--v'), busy: el.classList.contains('busy'), uSkin: h.bodyUniforms.uSkin.value, transparent: h.body.mesh.material.transparent, depth: h.body.mesh.children.find((c) => c.name === 'skin-depth').visible,
    bodies: h.scene.children.filter((c) => /^body-/.test(c.name)).map((c) => c.name + ':' + c.visible).join(' '), fit: h.scene.children.filter((c) => /^fit-/.test(c.name)).map((c) => c.name + ':' + c.visible).join(' ') }; })()`);
  await open(page, 'male'); await skin(page, 0.4); o.male = await st();
  await page.eval(`document.getElementById('btn-sex').click(); document.querySelector('[data-sex=female]').click()`);
  await page.eval(`new Promise((ok) => { const t = setInterval(() => { if (window.__h3d.ready && window.__h3d.sex === 'female') { clearInterval(t); ok(); } }, 10); })`);
  o.femaleAtOnce = await st();
  await page.eval(`window.__h3d.fits.female.then(() => 1)`); await page.wait(300); o.femaleThen = await st();
  await look(page, [0, 0.88, 0, 0, 3.5]); await page.shot('blender/out/slider/switch-female-04.jpeg');
  await page.eval(`document.getElementById('btn-sex').click(); document.querySelector('[data-sex=male]').click()`);
  await page.eval(`new Promise((ok) => { const t = setInterval(() => { if (window.__h3d.ready && window.__h3d.sex === 'male') { clearInterval(t); ok(); } }, 10); })`);
  await page.wait(300); o.maleAgain = await st();
  await skin(page, 1); o.maleSolid = await st();
  o.log = bad(page.log);
  return o;
};
