// Shared by the paint checks: the app at a body without reloading when it is there already, named views, the slider.
import { open, look, bad } from '../slider-checks/lib.mjs';
export { look, bad };
export async function at(page, sex, { w = 1440, h = 900, mobile = false, scale = 1, reload = false } = {}) {
  await page.size(w, h, mobile, scale);
  const there = !reload && (await page.eval(`!!(window.__h3d?.ready && window.__h3d.sex === '${sex}' && window.__h3d.view === 'body' && document.querySelector('#intro').classList.contains('hidden'))`));
  if (!there) await open(page, sex, { w, h, mobile, scale });
  await page.eval(`(window.__h3d.hold = { time: 0, idle: 0 }, window.__h3d.tween.active = false, 1)`);
  return page.eval(`import('/src/bodies.js').then((m) => m.BODIES['${sex}'].landmarks)`);
}
export const slider = (page, v) => page.eval(`window.__h3d.skinOpacity(${v}).then(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(1)))))`);
/** Named views of a body: [x, y, z, yaw, distance, up]. */
export function views(L) {
  const PI = Math.PI, T = L.trunk, K = L.K, H = L.H, S = L.S, E = L.E, W = L.W;
  return {
    front: [0, 0.88, 0, 0, 3.5], back: [0, 0.88, 0, PI, 3.5], side: [0, 0.88, 0, PI / 2, 3.5],
    target: [0, T[2] + 0.07, 0, 0, 1.55, 0.02], // the framing of refs/target-muscle-colour.png: chest, shoulders, abs
    chest: [S[0] * 0.5, T[3] - 0.06, 0, 0.35, 1.0], abs: [0, (T[1] + T[2]) / 2 + 0.03, 0, 0.3, 0.95], absside: [0, (T[1] + T[2]) / 2 + 0.03, 0, 1.1, 0.95],
    backup: [0, T[3] - 0.08, 0, PI - 0.3, 1.1], backlow: [0, T[1] + 0.05, 0, PI + 0.3, 1.0],
    arm: [(S[0] + W[0]) / 2, (S[1] + W[1]) / 2, 0, 0.5, 1.1], armback: [(S[0] + W[0]) / 2, (S[1] + W[1]) / 2, 0, PI - 0.6, 1.1],
    thigh: [K[0], K[1] + 0.2, 0, 0.35, 1.1], thighside: [K[0], K[1] + 0.22, 0, 1.45, 1.2], calf: [K[0], K[1] - 0.2, 0, PI - 0.3, 0.95], knee: [K[0], K[1], 0, 0.2, 0.6],
    glutes: [0, H[1] - 0.02, 0, PI - 0.35, 1.0], upper: [0, T[2] + 0.1, 0, 0, 1.9], upperback: [0, T[2] + 0.1, 0, PI, 1.9],
  };
}
