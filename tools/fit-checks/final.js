async () => {
  window.__res = null; window.__err = null;
  const h = window.__h3d;
  (async () => {
    const D = window.__dev, sex = h.sex;
    const c = await window.__devmod.check(h, sex);
    const out = { sex, check: { out: c.byNearestSkinVertex.outside, over05: c.byNearestSkinVertex.outsideOver0_5mm, worst: c.byNearestSkinVertex.worstMm, hist: c.byNearestSkinVertex.hist, worst20: c.byNearestSkinVertex.worst20 }, field: c.byField };
    out.cover = D.coverRep(D.shown);
    const V = [...D.views.full, ...D.views.shoulder, ...D.views.mid, ...D.views.hand.slice(0, 3), [D.input.to.E[0], D.input.to.E[1], D.input.to.E[2], Math.PI / 2, 0.6]];
    out.pokeRest = (await D.poke(V, 8, 0, 0)).join(',');
    for (const tm of [0.7, 1.3, 2.9, 4.4, 6.1, 8.3, 11]) out['poke@' + tm] = (await D.poke(V, 8, tm, 1)).join(',');
    D.keepGreen = true; await D.poke(V, 8, 2.9, 1); D.keepGreen = false;
    return out;
  })().then(r => window.__res = r, e => window.__err = String(e && e.stack || e));
  return 'started';
}
