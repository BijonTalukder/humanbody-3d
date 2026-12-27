// The bake of the muscle paint: per vertex of a skin body, which fitted muscle lies under it, how far the nearest
// border between two muscles is, how the fibres run. Writes public/models/new/<sex>.paint.bin (format: src/paint.js).
// Nothing here is part of the app's bundle.
//
//   1. npx vite --port 5183 --strictPort        (the app, dev server)
//   2. node tools/bake-fit.mjs                  (the receiver that writes the file, port 5184; it also serves this file)
//   3. either, with the headless Chrome of tools/slider-checks/README.txt running:
//        node tools/slider-checks/cdp.mjs tools/paint-checks/bake.mjs male      (and: female)
//      or by hand, in the console of http://localhost:5183/:
//        const dev = await import('http://localhost:5184/tools/paint-dev.js'); console.log(await dev.bake(__h3d, 'male'))
//   The bake goes by positions (welded skin vertices, rays into the fitted pieces), not by the vertex order of one
//   export: after the body or the fit was rebuilt, running it again is all that is needed. The file carries the vertex
//   count and a hash of the positions, and the app refuses a file that was made for another mesh.
//
// What it does (bakePaint):
//   1. raw id: from every skin vertex a ray goes inward along the normal; the first fitted piece it meets within
//      DEPTH is what lies under the vertex. Nothing met: "no muscle" (bone or fascia under the skin: shin, sternum).
//   2. small islands of an id take what surrounds them.
//   3. borders follow the sculpt: in a band of BAND metres either side of every raw border the ids are given out
//      again, from the insides of the regions outward, by a front that is slow in the grooves of the sculpt (aCav > 0)
//      and fast on the bellies. Two muscles therefore meet in the groove between them where there is one near.
//   4. the ids are smoothed (mean of the labels round a point in space, as body.js: soften), which gives every border
//      a place within the triangles it crosses; the distance to it along the mesh edges is the border distance.
//   5. fibre direction per id: the long axis of its fitted pieces (PCA), or by rule (FIBRE) for muscles that fan out
//      (towards the point they converge on) and for the sheets of the trunk. From it the stripe coordinate u is solved
//      per muscle (least squares over the mesh edges: u changes across the fibres at one metre per metre).
//   6. tendon: the kind of the piece; no muscle; and in the rectus abdominis the grooves of the sculpt (the bands
//      between its bellies and the line down the middle).
import { BODIES } from '../src/bodies.js';
import { encodePaint, hashPositions } from '../src/paint.js';

export const CAP = 0.02; // metres: border distances are kept up to here
export const UNIT = 0.00002; // metres per step of u
const DEPTH = 0.03, DEEP = 0.07, OUT = 0.004, CELL = 0.008;
const BAND = 0.014, LAMBDA = 10, SLIVER = 4e-4; // SLIVER: square metres of skin under which a muscle is not shown

// Fibre directions that the long axis of a piece does not give. x is "away from the midline" (mirrored for the left).
//   apex: the muscle fans out from a point; that point is the end of its fitted pieces in this direction, moved
//         `beyond` of the muscle's length further out.   dir: one direction for the whole muscle.
const FIBRE = [
  [/^Pectoralis major/i, { apex: [1, 0, 0], beyond: 0.06 }],
  [/^Deltoid/i, { apex: 'arm', beyond: 0.3 }], // down the upper arm, wherever the arm points (shoulder to elbow of the body's landmarks)
  [/^Trapezius/i, { apex: [1, 0.15, -0.1], beyond: 0.1 }],
  [/^Latissimus dorsi/i, { apex: [0.6, 1, 0.3], beyond: 0.15 }],
  [/^Gluteus medius/i, { apex: [0.4, -1, 0], beyond: 0.3 }],
  [/^Gluteus maximus/i, { dir: [0.75, -0.62, 0.1] }],
  [/^Serratus anterior/i, { dir: [-0.2, -0.45, 0.85] }],
  [/^External abdominal oblique/i, { dir: [-0.45, -0.75, 0.45] }],
  [/^Internal abdominal oblique/i, { dir: [-0.45, 0.75, 0.45] }],
  [/^Rectus abdominis/i, { dir: [0, 1, 0] }],
];

// Sheets that lie over a muscle and would take its place: [the sheet, what shows through it, within how many metres under it].
// Without the second it is left out altogether.
const COVER = [
  [/^Platysma/i],
  [/^External abdominal oblique/i, /^(Rectus abdominis|Pyramidalis)/i, 0.02], // its aponeurosis is the front of the rectus sheath
  [/^Iliotibial tract/i, /^(Vastus lateralis|Biceps femoris|Gluteus|Tensor fasciae latae|Rectus femoris)/i, 0.02], // the band down the outside of the thigh: the quads show through
  [/^Latissimus dorsi/i, /^(Erector spinae|Iliocostalis|Longissimus|Spinalis|Multifidus)/i, 0.02], // its aponeurosis over the lower back
];

class Heap { // smallest key first
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, val) {
    const k = this.k, v = this.v; let i = k.length; k.push(key); v.push(val);
    while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
    k[i] = key; v[i] = val;
  }
  pop() {
    const k = this.k, v = this.v, top = v[0]; this.key = k[0];
    const key = k.pop(), val = v.pop(), n = k.length;
    if (n) {
      let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && k[c + 1] < k[c]) c++; if (k[c] >= key) break; k[i] = k[c]; v[i] = v[c]; i = c; }
      k[i] = key; v[i] = val;
    }
    return top;
  }
}

/** The skin with the vertices that share a place counted as one. */
function weldSkin(geo) {
  const pos = geo.attributes.position.array, nrm = geo.attributes.normal.array, n = geo.attributes.position.count, idx = geo.index.array;
  const weld = new Uint32Array(n), seen = new Map();
  let m = 0;
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos[i * 3] * 2e4)},${Math.round(pos[i * 3 + 1] * 2e4)},${Math.round(pos[i * 3 + 2] * 2e4)}`;
    let j = seen.get(k);
    if (j === undefined) seen.set(k, (j = m++));
    weld[i] = j;
  }
  const P = new Float32Array(m * 3), U = new Float32Array(m * 3), cnt = new Float32Array(m);
  const field = (name, w = 1, at = 0) => { const a = geo.attributes[name].array, o = new Float32Array(m); for (let i = 0; i < n; i++) o[weld[i]] += a[i * w + at]; for (let j = 0; j < m; j++) o[j] /= cnt[j]; return o; };
  for (let i = 0; i < n; i++) {
    const j = weld[i] * 3;
    P[j] = pos[i * 3]; P[j + 1] = pos[i * 3 + 1]; P[j + 2] = pos[i * 3 + 2];
    U[j] += nrm[i * 3]; U[j + 1] += nrm[i * 3 + 1]; U[j + 2] += nrm[i * 3 + 2]; cnt[weld[i]]++;
  }
  for (let j = 0; j < m; j++) { const l = Math.hypot(U[j * 3], U[j * 3 + 1], U[j * 3 + 2]) || 1; U[j * 3] /= l; U[j * 3 + 1] /= l; U[j * 3 + 2] /= l; }
  const tris = [];
  for (let t = 0; t < idx.length; t += 3) { const a = weld[idx[t]], b = weld[idx[t + 1]], c = weld[idx[t + 2]]; if (a !== b && b !== c && a !== c) tris.push(a, b, c); }
  const T = Uint32Array.from(tris), area = new Float32Array(m);
  const pairs = new Set();
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const ar = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 6;
    area[T[t]] += ar; area[T[t + 1]] += ar; area[T[t + 2]] += ar;
    for (let e = 0; e < 3; e++) { const p = T[t + e], q = T[t + ((e + 1) % 3)]; pairs.add(p < q ? p * m + q : q * m + p); }
  }
  // neighbours of every vertex, with the length of the edge
  const deg = new Uint32Array(m + 1);
  for (const k of pairs) { const a = Math.floor(k / m), b = k - a * m; deg[a + 1]++; deg[b + 1]++; }
  for (let j = 0; j < m; j++) deg[j + 1] += deg[j];
  const nb = new Uint32Array(deg[m]), nl = new Float32Array(deg[m]), fill = deg.slice(0, m);
  let edge = 0;
  for (const k of pairs) {
    const a = Math.floor(k / m), b = k - a * m, l = Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
    nb[fill[a]] = b; nl[fill[a]++] = l; nb[fill[b]] = a; nl[fill[b]++] = l; edge += l;
  }
  return { n, m, weld, P, U, T, area, start: deg, nb, nl, edge: edge / pairs.size, cav: field('aCav'), fade: field('aFade'), cloth: field('aCloth') };
}

/** The fitted pieces in the world, their triangles in a grid, and a ray that asks for the first one inward. */
function fittedGrid(h, group, box) {
  const v = new h.THREE.Vector3();
  let nv = 0, nt = 0;
  for (const c of group.children) { nv += c.geometry.attributes.position.count; nt += c.geometry.index.count / 3; }
  const P = new Float32Array(nv * 3), T = new Uint32Array(nt * 3), piece = new Uint16Array(nt), first = new Uint32Array(group.children.length + 1);
  let av = 0, at = 0;
  group.children.forEach((c, k) => {
    const p = c.geometry.attributes.position, ix = c.geometry.index.array;
    first[k] = av;
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(c.matrix); P[(av + i) * 3] = v.x; P[(av + i) * 3 + 1] = v.y; P[(av + i) * 3 + 2] = v.z; }
    for (let i = 0; i < ix.length; i += 3, at++) { T[at * 3] = ix[i] + av; T[at * 3 + 1] = ix[i + 1] + av; T[at * 3 + 2] = ix[i + 2] + av; piece[at] = k; }
    av += p.count;
  });
  first[group.children.length] = av;
  const x0 = box.min.x - 0.06, y0 = box.min.y - 0.06, z0 = box.min.z - 0.06;
  const nx = Math.ceil((box.max.x + 0.06 - x0) / CELL), ny = Math.ceil((box.max.y + 0.06 - y0) / CELL), nz = Math.ceil((box.max.z + 0.06 - z0) / CELL);
  const cx = (x) => Math.min(nx - 1, Math.max(0, Math.floor((x - x0) / CELL))), cy = (y) => Math.min(ny - 1, Math.max(0, Math.floor((y - y0) / CELL))), cz = (z) => Math.min(nz - 1, Math.max(0, Math.floor((z - z0) / CELL)));
  const count = new Uint32Array(nx * ny * nz + 1);
  const each = (fn) => {
    for (let t = 0; t < nt; t++) {
      const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3;
      const i0 = cx(Math.min(P[a], P[b], P[c])), i1 = cx(Math.max(P[a], P[b], P[c])), j0 = cy(Math.min(P[a + 1], P[b + 1], P[c + 1])), j1 = cy(Math.max(P[a + 1], P[b + 1], P[c + 1])), k0 = cz(Math.min(P[a + 2], P[b + 2], P[c + 2])), k1 = cz(Math.max(P[a + 2], P[b + 2], P[c + 2]));
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) fn((i * ny + j) * nz + k, t);
    }
  };
  each((cell) => { count[cell + 1]++; });
  for (let i = 0; i < count.length - 1; i++) count[i + 1] += count[i];
  const list = new Uint32Array(count[count.length - 1]), fill = count.slice(0, count.length - 1);
  each((cell, t) => { list[fill[cell]++] = t; });
  const stamp = new Uint32Array(nt);
  let query = 0;
  /** First triangle met from (o) along (d, unit) within tmax: its index, or -1; ray.t is how far. With `all` (an array), every triangle met is put in it as t, index and the first is not looked for. */
  const ray = (ox, oy, oz, dx, dy, dz, tmax, all = null) => {
    query++;
    let best = Infinity, hit = -1;
    let i = cx(ox), j = cy(oy), k = cz(oz);
    const si = dx > 0 ? 1 : -1, sj = dy > 0 ? 1 : -1, sk = dz > 0 ? 1 : -1;
    const ti = Math.abs(CELL / (dx || 1e-12)), tj = Math.abs(CELL / (dy || 1e-12)), tk = Math.abs(CELL / (dz || 1e-12));
    let mi = ((dx > 0 ? x0 + (i + 1) * CELL : x0 + i * CELL) - ox) / (dx || 1e-12), mj = ((dy > 0 ? y0 + (j + 1) * CELL : y0 + j * CELL) - oy) / (dy || 1e-12), mk = ((dz > 0 ? z0 + (k + 1) * CELL : z0 + k * CELL) - oz) / (dz || 1e-12);
    let tIn = 0;
    while (tIn <= tmax && tIn <= best && i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz) {
      const cell = (i * ny + j) * nz + k;
      for (let q = count[cell]; q < count[cell + 1]; q++) {
        const t = list[q];
        if (stamp[t] === query) continue;
        stamp[t] = query;
        const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3;
        const e1x = P[b] - P[a], e1y = P[b + 1] - P[a + 1], e1z = P[b + 2] - P[a + 2], e2x = P[c] - P[a], e2y = P[c + 1] - P[a + 1], e2z = P[c + 2] - P[a + 2];
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz;
        if (det > -1e-14 && det < 1e-14) continue;
        const inv = 1 / det, sx = ox - P[a], sy = oy - P[a + 1], sz = oz - P[a + 2], u = (sx * px + sy * py + sz * pz) * inv;
        if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, w = (dx * qx + dy * qy + dz * qz) * inv;
        if (w < 0 || u + w > 1) continue;
        const d = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (all) { if (d >= 0 && d <= tmax) all.push(d, t); } else if (d >= 0 && d <= tmax && d < best) { best = d; hit = t; }
      }
      if (mi < mj && mi < mk) { tIn = mi; mi += ti; i += si; } else if (mj < mk) { tIn = mj; mj += tj; j += sj; } else { tIn = mk; mk += tk; k += sk; }
    }
    ray.t = best;
    return hit;
  };
  return { P, T, piece, first, ray, verts: nv, tris: nt };
}

/** Connected patches of one label: { comp (per vertex), size (area per patch), most (largest patch per label) }. */
function patches(S, lab, labels) {
  const { m, start, nb, area } = S;
  const comp = new Int32Array(m).fill(-1), size = [], of = [], stack = [];
  for (let s = 0; s < m; s++) {
    if (comp[s] >= 0) continue;
    const c = size.length; let a = 0;
    comp[s] = c; stack.push(s);
    while (stack.length) { const j = stack.pop(); a += area[j]; for (let q = start[j]; q < start[j + 1]; q++) { const o = nb[q]; if (comp[o] < 0 && lab[o] === lab[s]) { comp[o] = c; stack.push(o); } } }
    size.push(a); of.push(lab[s]);
  }
  const most = new Float32Array(labels);
  size.forEach((a, c) => { if (a > most[of[c]]) most[of[c]] = a; });
  return { comp, size, of, most };
}

/** Distance along the mesh edges from `seed` values (Infinity: not a seed), up to `cap`. cost(q): the length of edge q as it counts. */
function spread(S, dist, cap, carry = null, cost = null) {
  const { m, start, nb, nl } = S, heap = new Heap();
  for (let j = 0; j < m; j++) if (dist[j] < Infinity) heap.push(dist[j], j);
  while (heap.size) {
    const j = heap.pop(), d = heap.key;
    if (d > dist[j]) continue;
    for (let q = start[j]; q < start[j + 1]; q++) {
      const o = nb[q], e = d + (cost ? cost(j, o, nl[q]) : nl[q]);
      if (e < dist[o] && e <= cap) { dist[o] = e; if (carry) carry[o] = carry[j]; heap.push(e, o); }
    }
  }
  return dist;
}

/** For every vertex: half the shortest edge to a neighbour of another label (Infinity: none), spread to `cap`. */
function borderDistance(S, lab, cap, same = (a, b) => a === b) {
  const { m, start, nb, nl } = S, d = new Float64Array(m).fill(Infinity);
  for (let j = 0; j < m; j++) for (let q = start[j]; q < start[j + 1]; q++) if (!same(lab[j], lab[nb[q]]) && nl[q] / 2 < d[j]) d[j] = nl[q] / 2;
  return spread(S, d, cap);
}

function pca(pts) { // [x, y, z, ...] -> { c, axis, len }
  const n = pts.length / 3, c = [0, 0, 0];
  for (let i = 0; i < n; i++) { c[0] += pts[i * 3]; c[1] += pts[i * 3 + 1]; c[2] += pts[i * 3 + 2]; }
  c[0] /= n; c[1] /= n; c[2] /= n;
  const C = [0, 0, 0, 0, 0, 0]; // xx xy xz yy yz zz
  for (let i = 0; i < n; i++) { const x = pts[i * 3] - c[0], y = pts[i * 3 + 1] - c[1], z = pts[i * 3 + 2] - c[2]; C[0] += x * x; C[1] += x * y; C[2] += x * z; C[3] += y * y; C[4] += y * z; C[5] += z * z; }
  let a = [0.3, 1, 0.2];
  for (let it = 0; it < 60; it++) {
    const x = C[0] * a[0] + C[1] * a[1] + C[2] * a[2], y = C[1] * a[0] + C[3] * a[1] + C[4] * a[2], z = C[2] * a[0] + C[4] * a[1] + C[5] * a[2], l = Math.hypot(x, y, z) || 1;
    a = [x / l, y / l, z / l];
  }
  if (a[1] < 0) a = [-a[0], -a[1], -a[2]];
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { const t = (pts[i * 3] - c[0]) * a[0] + (pts[i * 3 + 1] - c[1]) * a[1] + (pts[i * 3 + 2] - c[2]) * a[2]; if (t < lo) lo = t; if (t > hi) hi = t; }
  return { c, axis: a, len: hi - lo };
}

/** The bake. Returns { buf, stats, debug } and leaves them on window.__paint. opt: { region(x, y, z) -> bool } bakes part of the body only. */
export async function bakePaint(h, sex, opt = {}) {
  const ms = {}; let t0 = performance.now();
  const lap = (k) => { ms[k] = Math.round(performance.now() - t0); t0 = performance.now(); };
  const wait = (f) => new Promise((r) => { const t = setInterval(() => { if (f()) { clearInterval(t); r(); } }, 100); });
  if (h.sex !== sex || !h.body || h.view !== 'body' || !document.querySelector('#intro').classList.contains('hidden')) {
    document.querySelector(`.choice[data-sex="${sex}"]`).click();
    await wait(() => h.ready && h.body && h.sex === sex);
    if (h.view !== 'body') { await h.setView('body'); await wait(() => h.ready && h.view === 'body'); }
  }
  const group = await h.fittedOf(sex);
  if (!group) throw new Error(`no fitted anatomy for the ${sex} body`);
  const geo = h.body.mesh.geometry, L = BODIES[sex].landmarks;
  lap('load');
  const S = weldSkin(geo), { m, P, U, start, nb, nl, area, cav } = S;
  lap('weld');
  geo.computeBoundingBox();
  const G = fittedGrid(h, group, geo.boundingBox);
  lap('grid');

  // ---- the table: one id per title, part and side
  const names = [{}], idOf = new Map(), pieceId = new Uint16Array(group.children.length), structOf = new Map();
  group.children.forEach((c, k) => {
    const r = c.userData.rec, key = `${r.structure.title}|${r.part}|${r.structure.side}`;
    let id = idOf.get(key);
    if (id === undefined) {
      idOf.set(key, (id = names.length));
      const sk = `${r.structure.title}|${r.structure.side}`;
      if (!structOf.has(sk)) structOf.set(sk, id);
      names.push({ t: r.structure.title, p: r.part === r.structure.title ? '' : r.part, s: r.structure.side, k: r.kind, m: structOf.get(sk) });
    } else if (r.kind === 'muscle') names[id].k = 'muscle';
    pieceId[k] = id;
  });
  const NL = names.length, st = new Uint16Array(NL); // st: the muscle (first id of its title and side) of an id
  for (let i = 1; i < NL; i++) st[i] = names[i].m;
  const sameMuscle = (a, b) => st[a] === st[b];

  // ---- 1. what lies under every vertex
  const lab = new Int32Array(m), depth = new Float32Array(m);
  const inRegion = opt.region || (() => true);
  const cover = names.map((e) => { const c = e.t && COVER.find(([re]) => re.test(e.t)); return !c ? undefined : c[1] ? { under: c[1], within: c[2] } : 0; }), met = [];
  let hits = 0, deepHits = 0;
  for (let j = 0; j < m; j++) {
    const x = P[j * 3], y = P[j * 3 + 1], z = P[j * 3 + 2];
    if (!inRegion(x, y, z)) continue;
    met.length = 0;
    G.ray(x + U[j * 3] * OUT, y + U[j * 3 + 1] * OUT, z + U[j * 3 + 2] * OUT, -U[j * 3], -U[j * 3 + 1], -U[j * 3 + 2], DEPTH + OUT, met);
    // the nearest piece that is not left out; a sheet gives way to the muscle it covers when that lies close under it
    let bt = Infinity, bid = 0;
    for (let k = 0; k < met.length; k += 2) { const id = pieceId[G.piece[met[k + 1]]]; if (cover[id] !== 0 && met[k] < bt) { bt = met[k]; bid = id; } }
    if (bid && cover[bid]) {
      const c = cover[bid]; let ut = Infinity, uid = 0;
      for (let k = 0; k < met.length; k += 2) { const id = pieceId[G.piece[met[k + 1]]]; if (c.under.test(names[id].t) && met[k] < bt + c.within && met[k] < ut) { ut = met[k]; uid = id; } }
      if (uid) { bid = uid; bt = ut; }
    }
    if (bid) { lab[j] = bid; depth[j] = bt - OUT; hits++; }
    else if (met.length === 0 && opt.deep !== 0) { // nothing within DEPTH (fat over the muscle, a hollow of the fit): look further in, once
      const t = G.ray(x + U[j * 3] * OUT, y + U[j * 3 + 1] * OUT, z + U[j * 3 + 2] * OUT, -U[j * 3], -U[j * 3 + 1], -U[j * 3 + 2], DEEP + OUT);
      if (t >= 0 && cover[pieceId[G.piece[t]]] !== 0) { lab[j] = pieceId[G.piece[t]]; depth[j] = G.ray.t - OUT; hits++; deepHits++; }
    }
  }
  const raw = lab.slice();
  lap('rays');

  // ---- 2. islands
  {
    const { comp, size, most } = patches(S, lab, NL);
    const open = new Uint8Array(m);
    let left = 0;
    const whole = new Float32Array(NL); // per muscle: all of it on the skin
    for (let j = 0; j < m; j++) whole[st[lab[j]]] += area[j];
    // a patch that is small next to its id's largest, or an id whose muscle has only a sliver on the skin (a deep piece seen through a gap)
    for (let j = 0; j < m; j++) if (size[comp[j]] < (lab[j] ? Math.max(2.5e-4, 0.05 * most[lab[j]]) : 5e-4) || (lab[j] && whole[st[lab[j]]] < SLIVER)) { open[j] = 1; left++; }
    for (let pass = 0; left && pass < 400; pass++) {
      const took = [];
      for (let j = 0; j < m; j++) if (open[j]) for (let q = start[j]; q < start[j + 1]; q++) if (!open[nb[q]]) { took.push(j, lab[nb[q]]); break; }
      if (!took.length) break;
      for (let k = 0; k < took.length; k += 2) { open[took[k]] = 0; lab[took[k]] = took[k + 1]; left--; }
    }
  }
  lap('islands');

  // ---- 3. borders into the grooves
  const groove = (c) => { const t = Math.min(1, Math.max(0, (c - 0.04) / 0.4)); return t * t * (3 - 2 * t); };
  for (let round = 0; round < (opt.rounds ?? 2); round++) {
    const d0 = borderDistance(S, lab, BAND * 1.6);
    const { comp, size } = patches(S, lab, NL), deepest = new Float32Array(size.length);
    for (let j = 0; j < m; j++) { const d = Math.min(d0[j], BAND * 1.6); if (d > deepest[comp[j]]) deepest[comp[j]] = d; }
    const key = new Float64Array(m).fill(Infinity), carry = lab.slice();
    for (let j = 0; j < m; j++) { const d = Math.min(d0[j], BAND * 1.6); if (d >= Math.min(BAND, 0.6 * deepest[comp[j]])) key[j] = -d; }
    spread(S, key, Infinity, carry, (a, b, l) => l * (1 + LAMBDA * groove((cav[a] + cav[b]) / 2)));
    lab.set(carry);
  }
  lap('grooves');

  // ---- 4. smooth ids, the place of the borders, the distance to them
  const C = Math.max(0.009, 1.6 * S.edge), C2 = C * C;
  const gkey = (x, y, z) => (Math.floor(x / C) + 512) * 1048576 + (Math.floor(y / C) + 8) * 1024 + Math.floor(z / C) + 512;
  const grid = new Map();
  for (let j = 0; j < m; j++) { const k = gkey(P[j * 3], P[j * 3 + 1], P[j * 3 + 2]); const cell = grid.get(k); if (cell) cell.push(j); else grid.set(k, [j]); }
  const nearBorder = borderDistance(S, lab, C * 1.5);
  const fin = lab.slice(), margin = new Float32Array(m).fill(1);
  const acc = new Float32Array(NL), accS = new Float32Array(NL), used = [];
  for (let j = 0; j < m; j++) {
    if (nearBorder[j] === Infinity) continue;
    const x = P[j * 3], y = P[j * 3 + 1], z = P[j * 3 + 2];
    let sum = 0; used.length = 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const cell = grid.get(gkey(x + a * C, y + b * C, z + c * C));
      if (cell) for (const o of cell) {
        const d = (P[o * 3] - x) ** 2 + (P[o * 3 + 1] - y) ** 2 + (P[o * 3 + 2] - z) ** 2;
        if (d < C2 && U[o * 3] * U[j * 3] + U[o * 3 + 1] * U[j * 3 + 1] + U[o * 3 + 2] * U[j * 3 + 2] > 0.1) {
          const w = area[o] * (1 - d / C2) ** 2;
          if (!acc[lab[o]] && !used.includes(lab[o])) used.push(lab[o]);
          acc[lab[o]] += w; accS[st[lab[o]]] += w; sum += w;
        }
      }
    }
    // the muscle with the most round the point, and of its parts the one with the most
    let s1 = -1, v1 = 0, v2 = 0;
    for (const l of used) { const s = st[l], v = accS[s]; if (s !== s1 && v > v1) { if (s1 >= 0) v2 = v1; v1 = v; s1 = s; } }
    for (const l of used) { const s = st[l]; if (s !== s1 && accS[s] > v2) v2 = accS[s]; }
    let best = lab[j], bv = -1;
    for (const l of used) if (st[l] === s1 && acc[l] > bv) { bv = acc[l]; best = l; }
    if (used.length) { fin[j] = best; margin[j] = Math.max(1e-4, (v1 - v2) / (sum || 1)); }
    for (const l of used) { acc[l] = 0; accS[st[l]] = 0; }
  }
  lab.set(fin);
  const dist = new Float64Array(m).fill(Infinity);
  for (let j = 0; j < m; j++) for (let q = start[j]; q < start[j + 1]; q++) {
    const o = nb[q];
    if (sameMuscle(lab[j], lab[o])) continue;
    const d = (nl[q] * margin[j]) / (margin[j] + margin[o]);
    if (d < dist[j]) dist[j] = d;
  }
  spread(S, dist, CAP * 1.2);
  lap('borders');

  // ---- colours: muscles that meet (or nearly: one vertex between them) get different ones
  const present = new Float32Array(NL); // area per id
  for (let j = 0; j < m; j++) present[lab[j]] += area[j];
  const near = new Map(); // "a,b" of muscles -> count
  const link = (a, b, w) => { if (a === b) return; const k = a < b ? a * 65536 + b : b * 65536 + a; near.set(k, (near.get(k) || 0) + w); };
  for (let j = 0; j < m; j++) for (let q = start[j]; q < start[j + 1]; q++) {
    const o = nb[q]; link(st[lab[j]], st[lab[o]], 1);
    for (let r = start[o]; r < start[o + 1]; r++) link(st[lab[j]], st[lab[nb[r]]], 0.02);
  }
  const adj = new Map();
  for (const [k, w] of near) { const a = Math.floor(k / 65536), b = k % 65536; (adj.get(a) || adj.set(a, []).get(a)).push([b, w]); (adj.get(b) || adj.set(b, []).get(b)).push([a, w]); }
  const colour = new Int8Array(NL).fill(-1);
  const order = [...adj.keys()].sort((a, b) => adj.get(b).length - adj.get(a).length);
  for (const s of order) {
    const cost = new Float32Array(8);
    for (const [o, w] of adj.get(s)) if (colour[o] >= 0) cost[colour[o]] += w;
    colour[s] = cost.indexOf(Math.min(...cost));
  }
  let clash = 0;
  for (let j = 0; j < m; j++) for (let q = start[j]; q < start[j + 1]; q++) { const a = st[lab[j]], b = st[lab[nb[q]]]; if (a !== b && colour[a] === colour[b]) clash++; }
  for (let i = 0; i < NL; i++) names[i].c = Math.max(0, colour[st[i]]);
  lap('colours');

  // ---- 5. fibres and the stripe coordinate
  const byId = Array.from({ length: NL }, () => []), byMuscle = new Map();
  group.children.forEach((c, k) => {
    const id = pieceId[k];
    if (!present[id]) return;
    const pts = byId[id], all = byMuscle.get(st[id]) || byMuscle.set(st[id], []).get(st[id]);
    const stepBy = Math.max(1, Math.floor((G.first[k + 1] - G.first[k]) / 3000));
    for (let i = G.first[k]; i < G.first[k + 1]; i += stepBy) { pts.push(G.P[i * 3], G.P[i * 3 + 1], G.P[i * 3 + 2]); all.push(G.P[i * 3], G.P[i * 3 + 1], G.P[i * 3 + 2]); }
  });
  const how = new Array(NL).fill(null); // per id: { axis } | { apex, R }
  for (let id = 1; id < NL; id++) {
    if (!present[id] || !byId[id].length) continue;
    const rule = FIBRE.find(([re]) => re.test(names[id].t))?.[1];
    const whole = pca(byMuscle.get(st[id])), sgn = whole.c[0] < 0 ? -1 : 1;
    if (rule?.dir) { const d = [rule.dir[0] * sgn, rule.dir[1], rule.dir[2]], l = Math.hypot(...d); how[id] = { axis: d.map((x) => x / l) }; }
    else if (rule?.apex) {
      const ap = rule.apex === 'arm' ? [L.E[0] - L.S[0], L.E[1] - L.S[1], L.E[2] - L.S[2]] : rule.apex;
      const d = [ap[0] * sgn, ap[1], ap[2]], l = Math.hypot(...d), dir = d.map((x) => x / l), pts = byMuscle.get(st[id]);
      const ts = []; for (let i = 0; i < pts.length; i += 3) ts.push(pts[i] * dir[0] + pts[i + 1] * dir[1] + pts[i + 2] * dir[2]);
      const sorted = Float64Array.from(ts).sort(), cut = sorted[Math.floor(sorted.length * 0.98)], lo = sorted[Math.floor(sorted.length * 0.02)];
      const a = [0, 0, 0]; let cnt = 0;
      for (let i = 0; i < ts.length; i++) if (ts[i] >= cut) { a[0] += pts[i * 3]; a[1] += pts[i * 3 + 1]; a[2] += pts[i * 3 + 2]; cnt++; }
      const far = (cut - lo) * rule.beyond;
      how[id] = { apex: [a[0] / cnt + dir[0] * far, a[1] / cnt + dir[1] * far, a[2] / cnt + dir[2] * far], R: (cut - lo) * 0.6 };
    } else how[id] = { axis: pca(byId[id]).axis };
  }
  // per vertex: the fibre direction f in the tangent plane, the direction across it g = n x f, and how fast u changes (k)
  const F = new Float32Array(m * 3), Gx = new Float32Array(m * 3), K = new Float32Array(m).fill(1);
  for (let j = 0; j < m; j++) {
    const w = how[lab[j]], nx = U[j * 3], ny = U[j * 3 + 1], nz = U[j * 3 + 2];
    let fx = 0, fy = 1, fz = 0;
    if (w?.apex) { fx = w.apex[0] - P[j * 3]; fy = w.apex[1] - P[j * 3 + 1]; fz = w.apex[2] - P[j * 3 + 2]; K[j] = Math.min(3, w.R / Math.max(0.02, Math.hypot(fx, fy, fz))); }
    else if (w) [fx, fy, fz] = w.axis;
    const d = fx * nx + fy * ny + fz * nz; fx -= d * nx; fy -= d * ny; fz -= d * nz;
    let l = Math.hypot(fx, fy, fz);
    if (l < 1e-4) { fx = ny; fy = -nx; fz = 0; l = Math.hypot(fx, fy) || 1; } // the surface faces along the fibres (an end of the muscle): any tangent
    fx /= l; fy /= l; fz /= l;
    F[j * 3] = fx; F[j * 3 + 1] = fy; F[j * 3 + 2] = fz;
    Gx[j * 3] = ny * fz - nz * fy; Gx[j * 3 + 1] = nz * fx - nx * fz; Gx[j * 3 + 2] = nx * fy - ny * fx;
  }
  // u: within a muscle, u(o) - u(j) = (how far o lies from j across the fibres). Solved by sweeps over the vertices.
  const u = new Float32Array(m);
  {
    const stl = new Int32Array(m); for (let j = 0; j < m; j++) stl[j] = st[lab[j]];
    const { comp, size } = patches(S, stl, NL), cx = new Float64Array(size.length * 3), cn = new Float64Array(size.length);
    for (let j = 0; j < m; j++) { const c = comp[j]; cx[c * 3] += P[j * 3]; cx[c * 3 + 1] += P[j * 3 + 1]; cx[c * 3 + 2] += P[j * 3 + 2]; cn[c]++; }
    for (let j = 0; j < m; j++) { const c = comp[j]; u[j] = K[j] * ((P[j * 3] - cx[c * 3] / cn[c]) * Gx[j * 3] + (P[j * 3 + 1] - cx[c * 3 + 1] / cn[c]) * Gx[j * 3 + 1] + (P[j * 3 + 2] - cx[c * 3 + 2] / cn[c]) * Gx[j * 3 + 2]); }
    const step = new Float32Array(nb.length); // per edge j -> o: what u(o) - u(j) should be
    for (let j = 0; j < m; j++) for (let q = start[j]; q < start[j + 1]; q++) {
      const o = nb[q];
      if (comp[o] !== comp[j]) { step[q] = NaN; continue; }
      const k = (K[j] + K[o]) / 2;
      step[q] = k * ((P[o * 3] - P[j * 3]) * (Gx[j * 3] + Gx[o * 3]) + (P[o * 3 + 1] - P[j * 3 + 1]) * (Gx[j * 3 + 1] + Gx[o * 3 + 1]) + (P[o * 3 + 2] - P[j * 3 + 2]) * (Gx[j * 3 + 2] + Gx[o * 3 + 2])) / 2;
    }
    for (let it = 0; it < (opt.sweeps ?? 300); it++) {
      for (let pass = 0; pass < 2; pass++) for (let jj = 0; jj < m; jj++) {
        const j = pass ? m - 1 - jj : jj;
        let s = 0, c = 0;
        for (let q = start[j]; q < start[j + 1]; q++) if (step[q] === step[q]) { s += u[nb[q]] - step[q]; c++; }
        if (c) u[j] += 1.6 * (s / c - u[j]);
      }
    }
    const mean = new Float64Array(size.length);
    for (let j = 0; j < m; j++) mean[comp[j]] += u[j] / cn[comp[j]];
    for (let j = 0; j < m; j++) u[j] -= mean[comp[j]];
  }
  lap('fibres');

  // ---- 6. tendon
  const ramp = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  let tendon = new Float32Array(m);
  for (let j = 0; j < m; j++) {
    const e = names[lab[j]];
    if (!lab[j] || e.k !== 'muscle') tendon[j] = 1;
    else if (/^Rectus abdominis/i.test(e.t)) tendon[j] = ramp(cav[j], 0.04, 0.34); // the bands between its bellies are the grooves of the sculpt
    // the line down the middle of the front of the trunk: linea alba, sternum
    const y = P[j * 3 + 1];
    if (P[j * 3 + 2] > 0 && U[j * 3 + 2] > 0.3 && y > L.crotch && y < L.trunk[4]) tendon[j] = Math.max(tendon[j], 1 - ramp(Math.abs(P[j * 3]), 0.005, 0.013));
  }
  for (let it = 0; it < 3; it++) { // softened along the mesh
    const o = new Float32Array(m);
    for (let j = 0; j < m; j++) { let s = 0, c = 0; for (let q = start[j]; q < start[j + 1]; q++) { s += tendon[nb[q]]; c++; } o[j] = c ? 0.5 * tendon[j] + (0.5 * s) / c : tendon[j]; }
    tendon = o;
  }
  lap('tendon');

  // ---- the file, per vertex of the mesh as it is drawn
  const n = S.n, out = { n, hash: hashPositions(geo.attributes.position.array, n), table: { cap: CAP, unit: UNIT, names }, id: new Uint16Array(n), u: new Int16Array(n), dist: new Uint8Array(n), tendon: new Uint8Array(n), fibre: new Int8Array(n * 3) };
  let clipped = 0;
  for (let i = 0; i < n; i++) {
    const j = S.weld[i];
    out.id[i] = lab[j];
    const q = Math.round(u[j] / UNIT); if (q > 32767 || q < -32768) clipped++;
    out.u[i] = Math.max(-32768, Math.min(32767, q));
    out.dist[i] = Math.max(1, Math.round((Math.min(dist[j], CAP) / CAP) * 255));
    out.tendon[i] = Math.round(tendon[j] * 255);
    out.fibre[i * 3] = Math.round(F[j * 3] * 127); out.fibre[i * 3 + 1] = Math.round(F[j * 3 + 1] * 127); out.fibre[i * 3 + 2] = Math.round(F[j * 3 + 2] * 127);
  }
  const buf = encodePaint(out);
  lap('encode');

  // ---- numbers
  let total = 0, none = 0, noneSeen = 0; const noneAt = { head: 0, hand: 0, foot: 0, shin: 0, knee: 0, trunkFront: 0, trunkBack: 0, arm: 0, thigh: 0 };
  for (let j = 0; j < m; j++) {
    total += area[j];
    if (lab[j]) continue;
    none++;
    const x = Math.abs(P[j * 3]), y = P[j * 3 + 1], z = P[j * 3 + 2];
    if (S.fade[j] < 0.5) { noneAt[y > L.trunk[4] ? 'head' : y < L.A[1] + 0.15 ? 'foot' : 'hand']++; continue; }
    noneSeen++;
    noneAt[y < L.K[1] - 0.06 ? 'shin' : y < L.K[1] + 0.08 ? 'knee' : y < L.crotch ? 'thigh' : x > L.S[0] + 0.02 ? 'arm' : z > 0 ? 'trunkFront' : 'trunkBack']++;
  }
  const list = [];
  for (let i = 1; i < NL; i++) if (present[i]) list.push([`${names[i].t}${names[i].p ? ` / ${names[i].p}` : ''}${names[i].s ? ` (${names[i].s[0]})` : ''}${names[i].k !== 'muscle' ? ` [${names[i].k}]` : ''}`, +(present[i] * 1e4).toFixed(1)]);
  list.sort((a, b) => b[1] - a[1]);
  const dh = [0, 0, 0, 0, 0, 0];
  for (let j = 0; j < m; j++) if (raw[j]) dh[depth[j] < 0.001 ? 0 : depth[j] < 0.003 ? 1 : depth[j] < 0.006 ? 2 : depth[j] < 0.012 ? 3 : depth[j] < 0.02 ? 4 : 5]++;
  const stats = {
    sex, vertices: n, welded: m, edgeMm: +(S.edge * 1000).toFixed(2), fitted: { verts: G.verts, tris: G.tris, pieces: group.children.length },
    hits, deepHits, hitDepth: { '<1mm': dh[0], '1-3': dh[1], '3-6': dh[2], '6-12': dh[3], '12-20': dh[4], '>20': dh[5] },
    idsInTable: NL - 1, idsOnSkin: list.length, musclesOnSkin: new Set(list.length ? [...Array(NL).keys()].filter((i) => i && present[i]).map((i) => st[i]) : []).size,
    noMuscle: { welded: none, whereSkinShows: noneSeen, at: noneAt, areaCm2: +(present[0] * 1e4).toFixed(0) }, skinAreaCm2: +(total * 1e4).toFixed(0),
    colourClashEdges: clash / 2, uClipped: clipped, bytes: buf.byteLength, ms, largest40: list.slice(0, 40).map(([k, a]) => `${k}: ${a} cm2`),
  };
  const res = { buf, stats, debug: { S, lab, raw, depth, dist, margin, u, F, tendon, names, st, list } };
  window.__paint = res;
  return res;
}

/** The bake, written to disk through tools/bake-fit.mjs (port 5184) and put on the body that is shown. */
export async function bake(h, sex, opt = {}) {
  const t = performance.now();
  const { buf, stats } = await bakePaint(h, sex, opt);
  const res = await fetch(`${new URL('/save', import.meta.url).href}?name=${sex}.paint.bin`, { method: 'POST', body: buf });
  if (!res.ok) throw new Error(`the file was not written: ${res.status}`);
  stats.totalMs = Math.round(performance.now() - t);
  if (h.body.setPaint) h.body.setPaint(buf.slice(0));
  return stats;
}

/** False colours on the body in place of its material, at rest: 'id' | 'muscle' | 'fibre' | 'dist' | 'tendon' | 'u' | 'raw' | null (back to normal). */
export function show(h, what) {
  const T = h.THREE, body = h.body, D = window.__paint.debug, { S, names, st } = D;
  let o = h.scene.getObjectByName('paint-debug');
  if (o) { o.traverse((c) => c.geometry?.dispose()); o.removeFromParent(); }
  body.mesh.visible = !what;
  if (!what) return;
  o = new T.Group(); o.name = 'paint-debug';
  const g = new T.BufferGeometry(), src = body.mesh.geometry, n = S.n, col = new Float32Array(n * 3);
  g.setIndex(src.index); g.setAttribute('position', src.attributes.position); g.setAttribute('normal', src.attributes.normal);
  const hue = (i) => { const c = new T.Color().setHSL(((i * 0.61803) % 1), 0.55 + 0.4 * ((i * 7) % 3) / 2, 0.38 + 0.28 * ((i * 5) % 4) / 3); return c; };
  for (let i = 0; i < n; i++) {
    const j = S.weld[i]; let c;
    if (what === 'id' || what === 'raw') { const l = (what === 'raw' ? D.raw : D.lab)[j]; c = l ? hue(l) : new T.Color(0.12, 0.12, 0.12); }
    else if (what === 'muscle') { const l = st[D.lab[j]]; c = l ? hue(l) : new T.Color(0.12, 0.12, 0.12); const d = Math.min(1, D.dist[j] / 0.003); c.multiplyScalar(0.35 + 0.65 * d); }
    else if (what === 'fibre') c = new T.Color(0.5 + 0.5 * D.F[j * 3], 0.5 + 0.5 * D.F[j * 3 + 1], 0.5 + 0.5 * D.F[j * 3 + 2]);
    else if (what === 'dist') { const d = Math.min(1, D.dist[j] / CAP); c = new T.Color(d, d, d); }
    else if (what === 'tendon') c = new T.Color(D.tendon[j], D.tendon[j], D.tendon[j]);
    else { const s = (((D.u[j] / 0.004) % 1) + 1) % 1; c = new T.Color(s, s, s); }
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new T.BufferAttribute(col, 3));
  const flat = what === 'id' || what === 'raw' || what === 'muscle';
  o.add(new T.Mesh(g, flat ? new T.MeshBasicMaterial({ vertexColors: true }) : new T.MeshLambertMaterial({ vertexColors: true })));
  if (what === 'fibre') { // short lines along the fibres, a little off the skin
    const seg = [];
    for (let j = 0; j < S.m; j += 2) {
      if (!D.lab[j]) continue;
      const x = S.P[j * 3] + S.U[j * 3] * 0.0015, y = S.P[j * 3 + 1] + S.U[j * 3 + 1] * 0.0015, z = S.P[j * 3 + 2] + S.U[j * 3 + 2] * 0.0015, k = 0.006;
      seg.push(x - D.F[j * 3] * k, y - D.F[j * 3 + 1] * k, z - D.F[j * 3 + 2] * k, x + D.F[j * 3] * k, y + D.F[j * 3 + 1] * k, z + D.F[j * 3 + 2] * k);
    }
    const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.BufferAttribute(Float32Array.from(seg), 3));
    o.children[0].material = new T.MeshBasicMaterial({ color: 0xd8d2c8 });
    o.add(new T.LineSegments(lg, new T.LineBasicMaterial({ color: 0x101014 })));
  }
  h.scene.add(o);
}
