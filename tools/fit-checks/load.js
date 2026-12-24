async () => {
  const h = window.__h3d, sex = window.__sex || 'male';
  const wait = (f) => new Promise((r) => { const t = setInterval(() => { if (f()) { clearInterval(t); r(); } }, 50); });
  document.querySelector(`.choice[data-sex="${sex}"]`).click();
  await wait(() => h.ready && h.body && h.sex === sex);
  const out = { sex, recordsBefore: h.records.length };
  let t = performance.now();
  await h.skinOpacity(0.35);
  out.firstShowMs = Math.round(performance.now() - t);
  const g = await h.fits[sex];
  out.pieces = g.children.length; out.visible = g.visible;
  t = performance.now();
  const buf = await (await fetch(`/models/new/${sex}.fit.bin`)).arrayBuffer();
  out.fetchMs = Math.round(performance.now() - t); t = performance.now();
  await h.setFitted(sex, buf);
  out.decodeBuildMs = Math.round(performance.now() - t);
  return out;
}
