async () => {
  const h = window.__h3d, old = window.__dev;
  const sex = window.__sex || 'male';
  const dev0 = await import('http://localhost:5184/tools/fit-dev.js?t=' + Date.now());
  const D = await dev0.setup(h, sex);
  const { fit, input } = D; const dev = dev0; D.dev = dev0;
  if (old && window.__opt === null) Object.assign(D, { r: old.r, m: old.m, buf: old.buf, arm: old.arm });
  D.coverRep = (P) => {
    const first = input.start[input.muscular.indexOf(true)], count = input.pos.length / 3 - first;
    const c = fit.cover(P, first, count, input.skin, input.to);
    const names = ['trunk+limbs', 'head', 'hand', 'foot'], out = {};
    for (let p = 0; p < 4; p++) { const b = [0, 0, 0, 0, 0, 0]; let n = 0; for (let j = 0; j < c.d.length; j++) if (c.part[j] === p) { const v = c.d[j] * 1000; n++; b[v < 1 ? 0 : v <= 6 ? 1 : v <= 10 ? 2 : v <= 20 ? 3 : v < 30 ? 4 : 5]++; } out[names[p]] = `n=${n} <1:${(b[0] / n * 100).toFixed(1)}% 1-6:${(b[1] / n * 100).toFixed(1)}% 6-10:${(b[2] / n * 100).toFixed(1)}% 10-20:${(b[3] / n * 100).toFixed(1)}% 20-30:${(b[4] / n * 100).toFixed(1)}% >30:${(b[5] / n * 100).toFixed(1)}%`; }
    D.c = c; return out;
  };
  window.__run = async (opt = {}) => {
    let t = performance.now();
    const r = fit.fitAnatomy(input, opt); D.r = r;
    const tf = performance.now() - t; t = performance.now();
    const arm = fit.armWeights(r.pos, input, input.to); D.arm = arm;
    const ta = performance.now() - t;
    const buf = fit.encodeFit(r.pos, input.start, input.muscular, input.mirrored, arm); D.buf = buf;
    await h.setFitted(h.sex, buf);
    const m = fit.measure(r.pos, input.skin, 0.04); D.m = m;
    const slim = (o) => JSON.parse(JSON.stringify(o, (k, v) => typeof v === 'number' ? +v.toFixed(2) : v));
    D.triRep = (P) => { const S = D.sdf; const by = []; let total = 0, area = 0; h.records.forEach((r, m) => { if (!input.muscular[m]) return; const idx = r.male.index.array, o = input.start[m]; let c = 0, a = 0, worst = 0, ys = 0; for (let t = 0; t < idx.length; t += 3) { const i = (o + idx[t]) * 3, j = (o + idx[t + 1]) * 3, k = (o + idx[t + 2]) * 3; const cx = (P[i] + P[j] + P[k]) / 3, cy = (P[i + 1] + P[j + 1] + P[k + 1]) / 3, cz = (P[i + 2] + P[j + 2] + P[k + 2]) / 3; const d = S.at(cx, cy, cz); if (d > 0.0003) { c++; const ux = P[j] - P[i], uy = P[j + 1] - P[i + 1], uz = P[j + 2] - P[i + 2], vx = P[k] - P[i], vy = P[k + 1] - P[i + 1], vz = P[k + 2] - P[i + 2]; const ar = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx); a += ar; ys += cy; if (d > worst) worst = d; } } if (c) { by.push([input.names[m], c, +(a * 1e4).toFixed(2), +(worst * 1000).toFixed(1), +(ys / c).toFixed(2)]); total += c; area += a; } }); by.sort((x, y) => y[2] - x[2]); return { trianglesOut: total, areaCm2: +(area * 1e4).toFixed(1), top: by.slice(0, 12).map(b => `${b[0]}: ${b[1]} tris, ${b[2]} cm2, worst ${b[3]} mm, y~${b[4]}`) }; };
    const rep = dev.report(input, m.d, (k) => input.muscular[k]);
    D.sdf ||= fit.skinSdf(input.skin, 0.003);
    const sd = new Float32Array(m.d.length); for (let i = 0; i < sd.length; i++) sd[i] = D.sdf.at(r.pos[i * 3], r.pos[i * 3 + 1], r.pos[i * 3 + 2]);
    const rs = dev.report(input, sd, (k) => input.muscular[k]); D.sd = sd;
    return { tris: (D.sdf ||= fit.skinSdf(input.skin, 0.003), null), field: { outside: rs.outside, over0_5: rs.outsideOver0_5mm, worst: rs.worstMm, worst8: rs.worst20.slice(0, 8), inside: r.log.insideM3 }, tf: Math.round(tf), ta: Math.round(ta), log: slim({ safety: r.log.safety }), hist: rep.hist, out: [rep.outside, rep.outsideOver0_5mm, rep.worstMm], cover: D.coverRep(r.pos), triLog: r.log.triangles.map(t => t.bad).join(','), tri: D.triRep(r.pos) };
  };
  D.poke = async (views, cols, time = 0, idle = 0) => {
    await h.skinOpacity(1);
    const g = await h.fits[h.sex]; g.visible = true;
    const mats = new Set(); g.traverse((o) => o.isMesh && mats.add(o.material));
    const keep = []; for (const m of mats) { keep.push([m, m.color.getHex(), m.emissive.getHex()]); m.color.set(0); m.emissive.set(0x00ff00); }
    D.sheet(views, cols, time, idle);
    const r = h.renderer, gl = r.getContext(), w = gl.drawingBufferWidth, hh = gl.drawingBufferHeight, px = new Uint8Array(w * hh * 4);
    gl.readPixels(0, 0, w, hh, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const rows = Math.ceil(views.length / cols), tw = w / cols, th = hh / rows, counts = new Array(views.length).fill(0);
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) { const k = (y * w + x) * 4; if (px[k + 1] > px[k] + 40 && px[k + 1] > px[k + 2] + 30) counts[Math.min(views.length - 1, Math.floor((hh - 1 - y) / th) * cols + Math.floor(x / tw))]++; }
    if (!D.keepGreen) { for (const [m, c, e] of keep) { m.color.setHex(c); m.emissive.setHex(e); } g.visible = false; }
    return counts;
  };
  const L = input.to, S = L.S, H = L.H, K = L.K, W = L.W;
  D.views = {
    full: [[0, 0.9, 0, 0, 3.3], [0, 0.9, 0, Math.PI, 3.3], [0, 0.9, 0, Math.PI / 2, 3.3], [0, 0.9, 0, -Math.PI / 2, 3.3]],
    shoulder: [[S[0], S[1] - 0.05, 0, 0.3, 0.9], [S[0], S[1] - 0.05, 0, Math.PI - 0.3, 0.9], [S[0] - 0.02, S[1] - 0.1, 0, 0.5, 0.75, -0.6], [S[0], S[1] - 0.03, 0, Math.PI / 2, 0.9, 0.5]],
    mid: [[0, H[1] - 0.05, 0, 0, 0.9], [0, H[1] - 0.05, 0, Math.PI, 0.9], [0, L.chin - 0.03, 0, 0.5, 0.7], [0, L.chin - 0.03, 0, Math.PI - 0.5, 0.7]],
    hand: [[W[0], W[1] - 0.08, W[2], 0, 0.55], [W[0], W[1] - 0.08, W[2], Math.PI / 2, 0.55], [W[0], W[1] - 0.08, W[2], Math.PI, 0.55], [W[0], W[1] - 0.08, W[2], -Math.PI / 2, 0.55]],
    low: [[K[0], K[1], 0, 0.2, 0.8], [K[0], K[1], 0, Math.PI - 0.2, 0.8], [W[0], W[1] - 0.07, W[2], Math.PI / 2, 0.55], [W[0], W[1] - 0.07, W[2], -Math.PI / 2 + 0.5, 0.55]],
  };
  const out = window.__opt === null ? null : await window.__run(window.__opt || {});
  await h.skinOpacity(window.__alpha ?? 0.35);
  if (window.__view !== null) D.sheet(D.views[window.__view || "hand"], 4);
  return out;
}
