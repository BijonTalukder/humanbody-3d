// The bake of the muscle paint (tools/paint-dev.js), run in the page. Arguments: sex, [options as JSON, e.g. '{"rounds":2}'].
// tools/bake-fit.mjs has to be running (it writes the file).
import { open, bad } from '../slider-checks/lib.mjs';
export default async (page, [sex = 'male', opt = '{}']) => {
  await open(page, sex);
  const stats = await page.eval(`import('http://localhost:5184/tools/paint-dev.js?t=' + Date.now()).then((dev) => dev.bake(window.__h3d, '${sex}', ${opt}))`);
  return { stats, log: bad(page.log) };
};
