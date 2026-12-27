// Every group, one by one, as a user meets it: chosen while looking from its own side, the app frames it itself;
// then a real tap on each of its dots, and what the panel names. Arguments: sex, folder for the pictures, [groups...]
//   node tools/slider-checks/cdp.mjs tools/paint-checks/audit.mjs male /tmp/out
// Reports for each group: its dots, whether the name and the meeting point lie outside the body's box on the screen
// and on the muscles' side, names that lie on one another or on a dot, and for each dot whether the tap named it.
import { at, look, views, bad } from './lib.mjs';
const CASES = [
  ['chest', 0, 'front'], ['shoulders', 1, 'front'], ['biceps', 1, 'front'], ['forearms', 1, 'front'], ['abs', 0, 'front'],
  ['obliques', 1, 'front'], ['quads', 1, 'front'], ['adductors', 1, 'front'], ['neck', 0, 'front'], ['abductors', 1, 'side'],
  ['traps', 0, 'back'], ['lats', 1, 'back'], ['midback', 0, 'back'], ['lowerback', 0, 'back'], ['triceps', 1, 'back'],
  ['hamstrings', 1, 'back'], ['calves', 1, 'back'], ['glutes', 0, 'back'],
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export default async (page, [sex = 'male', dir = '.', ...only]) => {
  let L = await at(page, sex, { w: 1100, h: 800 });
  await page.eval(`location.reload()`).catch(() => 0); await sleep(2500);
  L = await at(page, sex, { w: 1100, h: 800 });
  const V = views(L), out = {};
  const tap = async (x, y) => { await page.mouse('mouseMoved', x, y); await page.mouse('mousePressed', x, y); await page.mouse('mouseReleased', x, y); };
  for (const [g, side, view] of CASES) {
    if (only.length && !only.includes(g)) continue;
    const choose = async (ms) => {
      await page.mouse('mouseMoved', 4, 790); // (no hover label in the picture)
      await page.eval(`(() => { window.__h3d.selectGroup(null); return 1; })()`); await sleep(500);
      await look(page, V[view]);
      await page.eval(`(() => { window.__h3d.selectGroup('${g}', ${side}); return 1; })()`);
      await sleep(ms);
    };
    await choose(5200);
    await page.shot(`${dir}/a-${g}.jpeg`);
    const s = await page.eval(`(() => {
      const box = (e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; };
      const dots = [...document.querySelectorAll('.g-dot')].map((d) => ({ name: d.textContent.trim(), seen: +getComputedStyle(d).opacity > 0.5, dot: box(d.firstElementChild), label: box(d.lastElementChild) }));
      const pin = document.querySelector('#pin'), h = window.__h3d;
      const b = h.body && h.body.boxOf ? h.body.boxOf('${g}', ${side}) : null; let lo = 1e9, hi = -1e9;
      if (b) for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) { const p = new h.THREE.Vector3(x, y, z).project(h.camera); const sx = (p.x * 0.5 + 0.5) * innerWidth; lo = Math.min(lo, sx); hi = Math.max(hi, sx); }
      return { dots, pin: pin && getComputedStyle(pin).display !== 'none' ? box(pin) : null, pinText: pin?.textContent.trim(), group: [Math.round(lo), Math.round(hi)], panel: document.querySelector('#panel').innerText.split('\\n').filter(Boolean).slice(1, 3).join(' | ') };
    })()`);
    const faults = [];
    const over = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
    const hidden = s.dots.filter((d) => !d.seen).map((d) => d.name);
    s.dots = s.dots.filter((d) => d.seen);
    if (hidden.length) faults.push(`not seen from this view (dot hidden): ${hidden.join(', ')}`);
    s.dots.forEach((a, i) => s.dots.forEach((b, j) => { if (i < j && over(a.label, b.label)) faults.push(`names overlap: ${a.name} / ${b.name}`); if (i !== j && over(a.label, b.dot)) faults.push(`name of ${a.name} on the dot of ${b.name}`); }));
    if (s.pin && s.dots.length) {
      const mid = s.dots.reduce((t, d) => t + (d.dot[0] + d.dot[2]) / 2, 0) / s.dots.length, px = (s.pin[0] + s.pin[2]) / 2;
      if (s.pin[0] < s.group[1] && s.pin[2] > s.group[0]) faults.push(`group name inside the group's box on screen (${s.pin[0]}..${s.pin[2]} in ${s.group})`);
      if (s.pin[0] < 0 || s.pin[2] > 1100 - 380) faults.push(`group name off screen or under the panel (${s.pin[0]}..${s.pin[2]})`);
      s.dots.forEach((d) => { if (over(s.pin, d.label)) faults.push(`group name on the name of ${d.name}`); });
    }
    const taps = {};
    for (const d of s.dots) {
      // from a fresh choice of the group each time, so one wrong tap does not spoil the next
      if (s.dots.indexOf(d)) await choose(3600);
      const x = (d.dot[0] + d.dot[2]) / 2, y = (d.dot[1] + d.dot[3]) / 2;
      await tap(x, y); await sleep(1300);
      const p = await page.eval(`document.querySelector('#panel').innerText.split('\\n').filter(Boolean).slice(1, 5).join(' | ')`);
      taps[d.name] = p;
      // the panel must be that of one muscle or part, and its title the name on the dot (not just a mention of it)
      const [kind = '', title = ''] = p.split(' | ');
      if (!/^(MUSCLE ·|PART OF)/i.test(kind) || !title.toLowerCase().startsWith(d.name.toLowerCase().split(' (')[0])) faults.push(`tap on ${d.name} gave: ${p.slice(0, 70)}`);
      await page.mouse('mouseMoved', 4, 790); await sleep(150);
      await page.shot(`${dir}/a-${g}-${s.dots.indexOf(d)}.jpeg`);
    }
    out[g] = { dots: s.dots.map((d) => d.name), pin: s.pinText, faults, taps };
  }
  return { out, log: bad(page.log).slice(0, 5) };
};
