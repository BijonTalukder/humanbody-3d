async () => {
  const h = window.__h3d, out = {};
  const wait = (f, ms = 20000) => new Promise((r, j) => { const t0 = Date.now(), t = setInterval(() => { if (f()) { clearInterval(t); r(); } else if (Date.now() - t0 > ms) { clearInterval(t); j(new Error('timeout')); } }, 50); });
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const $ = (id) => document.getElementById(id);
  const fitsIn = () => h.scene.children.filter(c => /^fit-/.test(c.name)).map(c => `${c.name}:${c.visible}`);
  for (const sex of ['male', 'female']) {
    const o = (out[sex] = {});
    if (h.sex !== sex || !h.body) { document.querySelector(`.choice[data-sex="${sex}"]`).click(); await wait(() => h.ready && h.body && h.sex === sex); }
    if (h.view !== 'body') { await h.setView('body'); await wait(() => h.ready && h.view === 'body'); }
    await h.skinOpacity(1);
    o.bodyOpaque = { fits: fitsIn(), bodyVisible: h.body.mesh.visible, transparent: h.body.mesh.material.transparent, opacity: h.body.mesh.material.opacity };
    h.selectGroup('chest'); await sleep(300);
    o.group = { panelShown: !$('panel').classList.contains('hidden'), title: $('p-title').textContent, parts: $('p-parts').children.length, partsText: $('p-parts').textContent.trim().slice(0, 80), workouts: $('w-list').children.length };
    const part = $('p-parts').querySelector('button, [data-part], .chip'); if (part) { part.click(); await sleep(300); o.subPart = { title: $('p-title').textContent, sub: $('p-sub').textContent.slice(0, 60), parts: $('p-parts').textContent.trim().slice(0, 60) }; }
    await h.skinOpacity(0.35);
    o.seeThrough = { fits: fitsIn(), opacity: h.body.mesh.material.opacity, transparent: h.body.mesh.material.transparent };
    h.selectGroup('lats'); await sleep(300);
    o.groupWhileFaded = { title: $('p-title').textContent, panelShown: !$('panel').classList.contains('hidden') };
    h.selectGroup(null);
    await h.setView('muscles'); await wait(() => h.ready && h.view === 'muscles'); await sleep(300);
    o.muscles = { fits: fitsIn(), records: h.records.length, visibleRecs: h.records.filter(r => r.mesh && r.mesh.visible).length };
    const s = [...h.structures.values()].find(x => /^Biceps brachii/.test(x.title));
    h.select(s); await sleep(300);
    o.musclesSelect = { title: $('p-title').textContent, panelShown: !$('panel').classList.contains('hidden'), parts: $('p-parts').children.length };
    h.select(null);
    await h.setView('body'); await wait(() => h.ready && h.view === 'body'); await sleep(200);
    o.backInBody = { fits: fitsIn(), opacity: h.body.mesh.material.opacity };
    await h.skinOpacity(1);
    o.opaqueAgain = { fits: fitsIn(), opacity: h.body.mesh.material.opacity, transparent: h.body.mesh.material.transparent, depthWrite: h.body.mesh.material.depthWrite };
  }
  return out;
}
