async () => {
  // the poke test (skin solid, fitted muscles green, green pixels counted) from both sides: each view and its mirror
  const D = window.__dev, L = D.input.to, PI = Math.PI;
  const R = [...D.views.shoulder, ...D.views.hand.slice(0, 3), [L.E[0], L.E[1], L.E[2], PI / 2, 0.6], [L.E[0], L.E[1], L.E[2], 0, 0.6], [L.E[0], L.E[1], L.E[2], PI, 0.6], [L.K[0], L.K[1], 0, 0.2, 0.8], [L.K[0], L.K[1], 0, PI - 0.2, 0.8]];
  const M = R.map((v) => [-v[0], v[1], v[2], -v[3], v[4], v[5] || 0]);
  const out = { sex: window.__h3d.sex, views: 'shoulder x4, hand x3, elbow x3, knee x2' };
  for (const [tm, idle] of [[0, 0], [1.3, 1], [2.9, 1], [4.4, 1], [8.3, 1]]) {
    out[(idle ? 'idle@' : 'rest@') + tm] = { right: (await D.poke(R, 6, tm, idle)).join(','), left: (await D.poke(M, 6, tm, idle)).join(',') };
  }
  D.keepGreen = true; await D.poke([...R.slice(0, 6), ...M.slice(0, 6)], 6, 2.9, 1); D.keepGreen = false;
  return out;
}
