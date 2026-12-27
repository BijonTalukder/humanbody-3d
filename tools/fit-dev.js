// Making and checking the fit of the anatomy inside a body (src/fit.js), in the running app (dev server only).
// Nothing here is part of the app's bundle. It is loaded from tools/bake-fit.mjs (port 5184), which serves the
// files as they are, so that editing them does not make the dev server reload the page:
//   const dev = await import('http://localhost:5184/tools/fit-dev.js'); const D = await dev.setup(__h3d, 'male');
// The bake itself: await dev.bake(__h3d, 'male') (see tools/bake-fit.mjs).
import { BODIES, ZA } from '../src/bodies.js';
const FIT = new URL('../src/fit.js', import.meta.url).href;

/** Everything fitAnatomy needs, read from the running app. The Muscles view must have been opened once. */
export function collect(h, sex, fit) {
  const SPANS_SHOULDER = fit.SPANS_SHOULDER;
  const T = h.THREE, body = h.body;
  if (h.sex !== sex || !body) throw new Error(`show the ${sex} body first`);
  const base = h.fitBase(); // matrixWorld of every record with the root at its male size and place
  const recs = h.records;
  let n = 0;
  for (const r of recs) n += r.male.attributes.position.count;
  const pos = new Float32Array(n * 3), start = new Uint32Array(recs.length + 1), struct = new Uint16Array(recs.length), hull = new Uint8Array(recs.length).fill(1);
  const ids = new Map(), spans = [], v = new T.Vector3();
  let at = 0;
  recs.forEach((r, m) => {
    const s = r.structure;
    if (!ids.has(s)) { ids.set(s, ids.size); spans.push(s.system === 'muscular' && SPANS_SHOULDER.test(s.title) ? (/^Deltoid/i.test(s.title) ? 2 : 1) : 0); }
    struct[m] = ids.get(s);
    start[m] = at;
    const p = r.male.attributes.position, M = base[m];
    for (let i = 0; i < p.count; i++, at++) { v.fromBufferAttribute(p, i).applyMatrix4(M); pos[at * 3] = v.x; pos[at * 3 + 1] = v.y; pos[at * 3 + 2] = v.z; }
  });
  start[recs.length] = at;
  let nIdx = 0;
  for (const r of recs) nIdx += r.male.index.count;
  const index = new Uint32Array(nIdx);
  let ia = 0;
  recs.forEach((r, m) => { const a = r.male.index.array, o = start[m]; for (let k = 0; k < a.length; k++) index[ia++] = a[k] + o; });
  // skin: the body, then the head's own skin (not hair, brows, lashes, eyes)
  const bg = body.mesh.geometry, head = body.head.children.find((c) => c.geometry.attributes._blend) || null;
  const bn = bg.attributes.position.count, hn = head ? head.geometry.attributes.position.count : 0;
  const sp = new Float32Array((bn + hn) * 3), sn = new Float32Array((bn + hn) * 3), arm = new Float32Array(bn + hn);
  sp.set(bg.attributes.position.array.subarray(0, bn * 3)); sn.set(bg.attributes.normal.array.subarray(0, bn * 3));
  const armOn = new Uint8Array(bn + hn); // the skin vertices that take part in the arm's motion at all
  for (let i = 0; i < bn; i++) { arm[i] = bg.attributes.aArm.array[i * 2]; armOn[i] = arm[i] > 0 || bg.attributes.aArm.array[i * 2 + 1] > 0 ? 1 : 0; }
  const idx = new Uint32Array(bg.index.count + (head ? head.geometry.index.count : 0));
  idx.set(bg.index.array);
  if (head) {
    const hp = head.geometry.attributes.position, hq = head.geometry.attributes.normal;
    for (let i = 0; i < hn; i++) {
      sp[(bn + i) * 3] = hp.getX(i); sp[(bn + i) * 3 + 1] = hp.getY(i); sp[(bn + i) * 3 + 2] = hp.getZ(i);
      sn[(bn + i) * 3] = hq.getX(i); sn[(bn + i) * 3 + 1] = hq.getY(i); sn[(bn + i) * 3 + 2] = hq.getZ(i);
    }
    const hi = head.geometry.index.array;
    for (let k = 0; k < hi.length; k++) idx[bg.index.count + k] = hi[k] + bn;
  }
  let top = 0;
  for (let i = 0; i < bn + hn; i++) if (sp[i * 3 + 1] > top) top = sp[i * 3 + 1];
  return {
    pos, start, struct, spans: Uint8Array.from(spans), hull, index,
    skin: { pos: sp, nrm: sn, idx, headStart: bn, arm, armOn, armXY: bg.attributes.aArm.array },
    mirrored: base.map((M) => M.determinant() < 0),
    from: ZA.landmarks, to: BODIES[sex].landmarks, topFrom: 1.75, topTo: top,
    names: recs.map((r) => `${r.structure.title}${r.structure.side ? ` (${r.structure.side})` : ''}${r.part && r.part !== r.structure.title ? ` / ${r.part}` : ''}`),
    muscular: recs.map((r) => r.structure.system === 'muscular'),
  };
}

/** Shows fitted positions (world) as plain meshes in the scene, for looking at a fit before it is baked. */
export function preview(h, input, P, colour = null) {
  const T = h.THREE, base = h.fitBase();
  let g = h.scene.getObjectByName('fit-preview');
  if (g) { g.traverse((o) => o.isMesh && o.geometry.dispose()); g.removeFromParent(); }
  g = new T.Group(); g.name = 'fit-preview';
  const mats = { muscle: 0xb03b25, tendon: 0xd8cbb8, ligament: 0xb3ab9c, bone: 0xc4b9a2, cartilage: 0x9fb0ba, teeth: 0xd8d3c6 };
  const made = {};
  const inv = new T.Matrix4(), v = new T.Vector3();
  h.records.forEach((r, m) => {
    if (!input.muscular[m] && !preview.bones) return;
    const a = input.start[m], cnt = input.start[m + 1] - a, out = new Float32Array(cnt * 3);
    inv.copy(base[m]).invert();
    for (let i = 0; i < cnt; i++) { v.set(P[(a + i) * 3], P[(a + i) * 3 + 1], P[(a + i) * 3 + 2]).applyMatrix4(inv); out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z; }
    const geo = new T.BufferGeometry();
    geo.setIndex(r.male.index); geo.setAttribute('position', new T.BufferAttribute(out, 3));
    if (colour) { const c = new Float32Array(cnt * 3); for (let i = 0; i < cnt; i++) colour(a + i, c, i * 3); geo.setAttribute('color', new T.BufferAttribute(c, 3)); }
    geo.computeVertexNormals();
    const mat = colour ? (made.c ||= new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })) : (made[r.kind] ||= new T.MeshStandardMaterial({ color: mats[r.kind], roughness: 0.5 }));
    const mesh = new T.Mesh(geo, mat);
    mesh.matrixAutoUpdate = false; mesh.matrix.copy(base[m]); mesh.frustumCulled = false; mesh.name = input.names[m];
    g.add(mesh);
  });
  h.scene.add(g);
  return g;
}

/** Distribution of signed distances (metres, negative inside) and the worst pieces by name. */
export function report(input, d, only = null) {
  const n = d.length, mm = (x) => +(x * 1000).toFixed(2);
  let out = 0, out05 = 0, max = -9, cnt = 0;
  const hist = { '<-60': 0, '-60..-30': 0, '-30..-15': 0, '-15..-6': 0, '-6..-3': 0, '-3..-1': 0, '-1..0': 0, '0..0.5': 0, '0.5..2': 0, '2..5': 0, '5..10': 0, '>10': 0 };
  const edges = [-60, -30, -15, -6, -3, -1, 0, 0.5, 2, 5, 10], keys = Object.keys(hist);
  const worst = [];
  for (let m = 0; m < input.start.length - 1; m++) {
    if (only && !only(m)) continue;
    let w = -9, c = 0, c05 = 0;
    for (let i = input.start[m]; i < input.start[m + 1]; i++) {
      const v = d[i] * 1000; cnt++;
      let k = 0; while (k < edges.length && v >= edges[k]) k++;
      hist[keys[k]]++;
      if (v > 0) { out++; c++; } if (v > 0.5) { out05++; c05++; }
      if (v > w) w = v;
    }
    if (w > max) max = w;
    worst.push([input.names[m], +w.toFixed(2), c05, c, input.start[m + 1] - input.start[m]]);
  }
  worst.sort((a, b) => b[1] - a[1]);
  return { vertices: cnt, outside: out, outsideOver0_5mm: out05, worstMm: +max.toFixed(2), hist, worst20: worst.slice(0, 20).map((w) => `${w[0]}: ${w[1]} mm, ${w[2]}/${w[4]} over 0.5`) };
}

/** Brings the app to the body view of `sex` with the anatomy loaded, and collects the input. */
export async function setup(h, sex) {
  const wait = (f) => new Promise((r) => { const t = setInterval(() => { if (f()) { clearInterval(t); r(); } }, 100); });
  if (h.sex !== sex || !h.body || document.querySelector('#intro:not(.hidden)')) {
    document.querySelector(`.choice[data-sex="${sex}"]`).click();
    await wait(() => h.ready && h.body && h.sex === sex);
  }
  if (!h.records.length) { await h.setView('muscles'); await wait(() => h.ready && h.records.length); }
  if (h.view !== 'body') { await h.setView('body'); await wait(() => h.ready && h.view === 'body'); }
  const fit = await import(`${FIT}?t=${Date.now()}`);
  const input = collect(h, sex, fit);
  const D = (window.__dev = { dev: await import(import.meta.url), fit, input });
  // looking: skin(v) fades the body, cam(...) places the camera, the idle motion is held still
  D.skin = (v) => h.skinOpacity ? h.skinOpacity(v) : null;
  D.cam = (tx, ty, tz, az, dist, el = 0) => { h.tween.active = false; h.controls.target.set(tx, ty, tz); h.camera.position.set(tx + Math.sin(az) * Math.cos(el) * dist, ty + Math.sin(el) * dist, tz + Math.cos(az) * Math.cos(el) * dist); h.controls.update(); };
  for (const id of ['topbar', 'toolbar', 'hint']) document.getElementById(id).style.display = 'none';
  /**
   * Several views in one picture: the frame loop is stopped and the canvas drawn in tiles.
   * views: [[tx, ty, tz, azimuth, distance, elevation?], ...]; time, idle: the moment of the idle motion.
   */
  D.sheet = (views, cols = views.length, time = 0, idle = 0) => {
    const r = h.renderer, c = r.domElement, T = h.THREE;
    r.setAnimationLoop(null);
    h.bodyUniforms.uTime.value = time; h.bodyUniforms.uIdle.value = idle;
    const size = r.getSize(new T.Vector2()), rows = Math.ceil(views.length / cols), tw = size.x / cols, th = size.y / rows;
    h.camera.clearViewOffset(); h.camera.aspect = tw / th; h.camera.updateProjectionMatrix();
    r.setScissorTest(true);
    views.forEach((v, k) => {
      const x = (k % cols) * tw, y = size.y - (Math.floor(k / cols) + 1) * th;
      r.setViewport(x, y, tw, th); r.setScissor(x, y, tw, th);
      h.camera.position.set(v[0] + Math.sin(v[3]) * Math.cos(v[5] || 0) * v[4], v[1] + Math.sin(v[5] || 0) * v[4], v[2] + Math.cos(v[3]) * Math.cos(v[5] || 0) * v[4]);
      h.camera.lookAt(v[0], v[1], v[2]); h.camera.updateMatrixWorld(true);
      r.render(h.scene, h.camera);
    });
    r.setScissorTest(false); r.setViewport(0, 0, size.x, size.y);
  };
  return D;
}

/**
 * The idle motion, checked: skin and fitted vertices are both moved as the shader moves them (src/fit.js:
 * bodyIdle) at each of `times`, the skin's normals are made anew, and the signed distance is measured again.
 * arm: Uint8Array, two per fitted vertex. rest: the distances at rest (only what lay within 15 mm of the skin
 * is looked at). Returns per time the number of muscular vertices outside, over 0.5 mm, and the worst, with names.
 */
export function idleCheck(fit, input, P, arm, rest, times) {
  const s = input.skin, sv = s.pos.length / 3, L = input.to, n = P.length / 3, p = [0, 0, 0];
  const pick = [];
  for (let m = 0; m < input.start.length - 1; m++) if (input.muscular[m]) for (let i = input.start[m]; i < input.start[m + 1]; i++) if (rest[i] > -0.015) pick.push(i);
  const meshOf = (i) => { let a = 0, b = input.start.length - 1; while (b - a > 1) { const c = (a + b) >> 1; if (input.start[c] <= i) a = c; else b = c; } return a; };
  const out = [];
  for (const time of times) {
    const sp = new Float32Array(sv * 3), sn = new Float32Array(sv * 3);
    for (let j = 0; j < sv; j++) {
      p[0] = s.pos[j * 3]; p[1] = s.pos[j * 3 + 1]; p[2] = s.pos[j * 3 + 2];
      const body = j < s.headStart;
      fit.bodyIdle(p, body ? s.armXY[j * 2] : 0, body ? s.armXY[j * 2 + 1] : 0, time, L);
      sp[j * 3] = p[0]; sp[j * 3 + 1] = p[1]; sp[j * 3 + 2] = p[2];
    }
    for (let t = 0; t < s.idx.length; t += 3) {
      const a = s.idx[t] * 3, b = s.idx[t + 1] * 3, c = s.idx[t + 2] * 3;
      const ux = sp[b] - sp[a], uy = sp[b + 1] - sp[a + 1], uz = sp[b + 2] - sp[a + 2], vx = sp[c] - sp[a], vy = sp[c + 1] - sp[a + 1], vz = sp[c + 2] - sp[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const k of [a, b, c]) { sn[k] += nx; sn[k + 1] += ny; sn[k + 2] += nz; }
    }
    // vertices doubled along seams (the head) keep the direction of their rest normal's neighbours: use the rest normal where the sum is degenerate
    for (let j = 0; j < sv; j++) { const l = Math.hypot(sn[j * 3], sn[j * 3 + 1], sn[j * 3 + 2]); if (l > 1e-12) { sn[j * 3] /= l; sn[j * 3 + 1] /= l; sn[j * 3 + 2] /= l; } else { sn[j * 3] = s.nrm[j * 3]; sn[j * 3 + 1] = s.nrm[j * 3 + 1]; sn[j * 3 + 2] = s.nrm[j * 3 + 2]; } }
    const Q = new Float32Array(pick.length * 3);
    pick.forEach((i, k) => {
      p[0] = P[i * 3]; p[1] = P[i * 3 + 1]; p[2] = P[i * 3 + 2];
      fit.bodyIdle(p, arm[i * 2] / 255, arm[i * 2 + 1] / 255, time, L);
      Q[k * 3] = p[0]; Q[k * 3 + 1] = p[1]; Q[k * 3 + 2] = p[2];
    });
    const m = fit.measure(Q, { pos: sp, nrm: sn, headStart: s.headStart }, 0.04);
    let outside = 0, over = 0, worst = -9, at = -1;
    const by = new Map();
    for (let k = 0; k < pick.length; k++) {
      const d = m.d[k];
      if (d > 0) outside++;
      if (d > 0.0005) { over++; const name = input.names[meshOf(pick[k])]; const e = by.get(name) || [0, 0]; e[0]++; e[1] = Math.max(e[1], d); by.set(name, e); }
      if (d > worst) { worst = d; at = pick[k]; }
    }
    out.push({ time, looked: pick.length, outside, over0_5mm: over, worstMm: +(worst * 1000).toFixed(2), worstAt: input.names[meshOf(at)], pieces: [...by.entries()].sort((a, b) => b[1][1] - a[1][1]).slice(0, 8).map(([k, v]) => `${k}: ${v[0]} verts, ${(v[1] * 1000).toFixed(2)} mm`) });
  }
  return out;
}

/**
 * The bake: fits the anatomy to the body of `sex`, gives it the arm's weights, and posts the file to
 * tools/bake-fit.mjs, which writes public/models/new/<sex>.fit.bin. Returns the times and the check.
 */
export async function bake(h, sex, opt = {}) {
  const D = await setup(h, sex), { fit, input } = D;
  let t = performance.now();
  const r = fit.fitAnatomy(input, opt);
  const fitMs = Math.round(performance.now() - t); t = performance.now();
  const arm = fit.armWeights(r.pos, input, input.to);
  const armMs = Math.round(performance.now() - t);
  const m = fit.measure(r.pos, input.skin, 0.04); D.m = m;
  // the room under the skin of every vertex: the lesser of the two measures (the nearest skin vertex and its normal; the field, which knows the folds)
  const S = (D.sdf ||= fit.skinSdf(input.skin, 0.003)), room = new Float32Array(m.d.length);
  for (let i = 0; i < room.length; i++) room[i] = Math.max(0, -Math.max(m.d[i], S.at(r.pos[i * 3], r.pos[i * 3 + 1], r.pos[i * 3 + 2])));
  const buf = fit.encodeFit(r.pos, input.start, input.muscular, input.mirrored, arm, room);
  Object.assign(D, { r, arm, buf, room });
  const rep = report(input, m.d, (k) => input.muscular[k]);
  const res = await fetch(`${new URL('/save', import.meta.url).href}?name=${sex}.fit.bin`, { method: 'POST', body: buf });
  if (!res.ok) throw new Error(`the file was not written: ${res.status}`);
  await h.setFitted(sex, buf);
  return { sex, fitMs, armMs, bytes: buf.byteLength, outside: rep.outside, outsideOver0_5mm: rep.outsideOver0_5mm, worstMm: rep.worstMm, hist: rep.hist, worst20: rep.worst20 };
}

/**
 * The check of what the app really shows: the vertices of the fitted group as it was loaded from the baked
 * file (16 bit, through each piece's matrix), measured against the skin. Returns the report and leaves the
 * positions in D.shown.
 */
export async function check(h, sex) {
  const D = window.__dev?.input && h.sex === sex ? window.__dev : await setup(h, sex), { fit, input } = D;
  await h.skinOpacity(0.35);
  const g = await h.fits[sex];
  if (!g) throw new Error('no fitted anatomy is loaded');
  const P = new Float32Array(input.pos.length), v = new h.THREE.Vector3();
  let k = 0, verts = 0;
  for (let m = 0; m < input.start.length - 1; m++) {
    if (!input.muscular[m]) continue;
    const mesh = g.children[k++], p = mesh.geometry.attributes.position;
    if (p.count !== input.start[m + 1] - input.start[m]) throw new Error(`piece ${m} does not match`);
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrix); const o = (input.start[m] + i) * 3; P[o] = v.x; P[o + 1] = v.y; P[o + 2] = v.z; }
    verts += p.count;
  }
  D.shown = P;
  const m = fit.measure(P, input.skin, 0.04); D.shownD = m.d;
  const rep = report(input, m.d, (q) => input.muscular[q]);
  const S = (D.sdf ||= fit.skinSdf(input.skin, 0.003)), sd = new Float32Array(m.d.length);
  for (let i = 0; i < sd.length; i++) sd[i] = S.at(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
  const rs = report(input, sd, (q) => input.muscular[q]);
  return { sex, pieces: k, vertices: verts, byNearestSkinVertex: rep, byField: { outside: rs.outside, outsideOver0_5mm: rs.outsideOver0_5mm, worstMm: rs.worstMm, worst: rs.worst20.slice(0, 6) } };
}

/**
 * How crumpled the pieces are: per piece whose name matches `re`, the share of inner edges whose two triangles
 * meet at more than 60 degrees, for each set of positions in `sets` ({ name: Float32Array }). Edges are taken
 * by position (a piece's vertices doubled along its seams are one), so a seam is not counted as an edge of the rim.
 */
export function sharp(input, sets, re) {
  const meshOf = (i) => { let a = 0, b = input.start.length - 1; while (b - a > 1) { const c = (a + b) >> 1; if (input.start[c] <= i) a = c; else b = c; } return a; };
  const tris = new Map();
  const I = input.index;
  for (let t = 0; t < I.length; t += 3) { const m = meshOf(I[t]); if (!re.test(input.names[m])) continue; (tris.get(m) || tris.set(m, []).get(m)).push(t); }
  const out = {};
  for (const [m, ts] of tris) {
    const P0 = input.pos, ids = new Map(), weld = (i) => { const k = `${P0[i * 3].toFixed(5)},${P0[i * 3 + 1].toFixed(5)},${P0[i * 3 + 2].toFixed(5)}`; if (!ids.has(k)) ids.set(k, ids.size); return ids.get(k); };
    const E = new Map();
    ts.forEach((t, f) => { const w = [weld(I[t]), weld(I[t + 1]), weld(I[t + 2])]; for (let e = 0; e < 3; e++) { const a = w[e], b = w[(e + 1) % 3], k = a < b ? a * 1e7 + b : b * 1e7 + a; (E.get(k) || E.set(k, []).get(k)).push(f); } });
    const row = {};
    for (const [name, P] of Object.entries(sets)) {
      const N = ts.map((t) => { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3; const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]; const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(...n) || 1; return n.map((v) => v / l); });
      let s60 = 0, tot = 0;
      for (const fs of E.values()) { if (fs.length !== 2) continue; tot++; const p = N[fs[0]], q = N[fs[1]]; if (p[0] * q[0] + p[1] * q[1] + p[2] * q[2] < 0.5) s60++; }
      row[name] = +((100 * s60) / Math.max(tot, 1)).toFixed(1);
    }
    out[`${input.names[m]}#${m}`] = row;
  }
  return out;
}
