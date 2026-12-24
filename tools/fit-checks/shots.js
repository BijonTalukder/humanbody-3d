async () => { window.__shoot = async (set, alpha, time = 0, idle = 0) => {
  const D = window.__dev, h = window.__h3d, L = D.input.to, q = { set, alpha, time, idle };
  const S = L.S, H = L.H, K = L.K, W = L.W, PI = Math.PI;
  const sets = {
    full: [[0, 0.9, 0, 0, 3.3], [0, 0.9, 0, PI, 3.3], [0, 0.9, 0, PI / 2, 3.3], [0, 0.9, 0, -PI / 2, 3.3]],
    close: [
      [S[0], S[1] - 0.05, 0, 0.3, 0.8], [S[0] - 0.02, S[1] - 0.1, 0, 0.5, 0.7, -0.6], [S[0], S[1] - 0.05, 0, PI - 0.3, 0.8], [0, H[1] - 0.05, 0, 0, 0.85],
      [0, L.chin - 0.03, 0, 0.4, 0.6], [0, L.chin - 0.03, 0, PI - 0.5, 0.6], [K[0], K[1], 0, 0.2, 0.7], [W[0], W[1] - 0.08, W[2], PI / 2, 0.5],
    ],
    close2: [
      [W[0], W[1] - 0.08, W[2], 0, 0.5], [W[0], W[1] - 0.08, W[2], PI, 0.5], [K[0], K[1], 0, PI - 0.2, 0.7], [0, H[1] - 0.05, 0, PI, 0.85],
      [S[0], S[1] - 0.03, 0, PI / 2, 0.8, 0.5], [L.E[0], L.E[1], L.E[2], PI / 2, 0.6], [0, 0.12, 0.05, 0.5, 0.7, 0.4], [0, L.chin + 0.08, 0, PI / 2, 0.55],
    ],
  };
  await h.skinOpacity(q.alpha);
  const g = await h.fits[h.sex];
  D.sheet(sets[q.set], 4, q.time || 0, q.idle || 0);
  return { alpha: q.alpha, fitVisible: g.visible, set: q.set };
}; return 'ok'; }
