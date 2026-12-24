async () => {
  const D = window.__dev, h = window.__h3d, input = D.input, P = D.r.pos, S = D.sdf, L = input.to;
  const by = new Map();
  const W = [[.6,.2,.2],[.2,.6,.2],[.2,.2,.6],[.34,.33,.33],[.45,.45,.1],[.45,.1,.45],[.1,.45,.45],[.8,.1,.1],[.1,.8,.1],[.1,.1,.8]];
  h.records.forEach((r, m) => {
    if (!input.muscular[m]) return;
    const idx = r.male.index.array, o = input.start[m];
    for (let t = 0; t < idx.length; t += 3) {
      const i = (o + idx[t]) * 3, j = (o + idx[t + 1]) * 3, k = (o + idx[t + 2]) * 3;
      const e = Math.max(Math.hypot(P[i]-P[j],P[i+1]-P[j+1],P[i+2]-P[j+2]), Math.hypot(P[i]-P[k],P[i+1]-P[k+1],P[i+2]-P[k+2]), Math.hypot(P[k]-P[j],P[k+1]-P[j+1],P[k+2]-P[j+2]));
      let worst = -1;
      for (const w of W) { const d = S.at(w[0]*P[i]+w[1]*P[j]+w[2]*P[k], w[0]*P[i+1]+w[1]*P[j+1]+w[2]*P[k+1], w[0]*P[i+2]+w[1]*P[j+2]+w[2]*P[k+2]); if (d > worst) worst = d; }
      if (worst > 0.001) { const name = input.names[m]; const q = by.get(name) || { n: 0, worst: 0, edge: 0, x: 0, y: 0, z: 0 }; q.n++; q.worst = Math.max(q.worst, worst); q.edge = Math.max(q.edge, e); q.x += Math.abs(P[i]); q.y += P[i+1]; q.z += P[i+2]; by.set(name, q); }
    }
  });
  const a = [...by.entries()].sort((p, q) => q[1].worst - p[1].worst);
  return { S: L.S, pieces: a.length, tris: a.reduce((s, e) => s + e[1].n, 0), top: a.slice(0, 40).map(([k, v]) => `${k}: ${v.n} tris, worst ${(v.worst*1000).toFixed(1)} mm, edge ${(v.edge*1000).toFixed(0)} mm, at ${(v.x/v.n).toFixed(2)},${(v.y/v.n).toFixed(2)},${(v.z/v.n).toFixed(2)}`) };
}
