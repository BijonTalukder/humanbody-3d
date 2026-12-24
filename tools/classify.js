// Dev tool, not part of the app. Query: sex=male|female, view=front|back|side, show=groups|grid|za, zoom, cy.
// Result: window.__result = { base64 of one byte per body vertex: 0 = no group, n = GROUPS[n-1] }.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GROUPS, groupOf, parseName } from '../src/groups.js';
import { BODIES, ZA } from '../src/bodies.js';

const q = new URLSearchParams(location.search);
const sex = q.get('sex') || 'male';
const show = q.get('show') || 'groups';
const log = (...a) => { document.getElementById('log').textContent += a.join(' ') + '\n'; };

const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight, false);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x151517);
scene.add(new THREE.HemisphereLight(0xffffff, 0x333333, 2.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
scene.add(sun);
const zoom = +(q.get('zoom') || 1), cy = +(q.get('cy') || 0.9), cx = +(q.get('cx') || 0);
const hh = 1.0 / zoom, aspect = innerWidth / innerHeight;
const cam = new THREE.OrthographicCamera(-hh * aspect, hh * aspect, hh, -hh, 0.01, 20);
const view = q.get('view') || 'front';
const dir = { front: [0, 0, 1], back: [0, 0, -1], side: [1, 0, 0], q: [0.7, 0, 0.7], qb: [-0.7, 0, -0.7] }[view];
cam.position.set(cx + dir[0] * 5, cy, dir[2] * 5);
cam.lookAt(cx, cy, 0);
sun.position.copy(cam.position).add(new THREE.Vector3(-1, 2, 0));

const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('/draco/'));

function grid() {
  const g = new THREE.Group();
  const mat = new THREE.LineBasicMaterial({ color: 0x3a5a7a, transparent: true, opacity: 0.6, depthTest: false });
  const mat5 = new THREE.LineBasicMaterial({ color: 0x6fb0ff, depthTest: false });
  const horiz = view === 'side' ? 'z' : 'x';
  for (let i = -10; i <= 20; i++) {
    const v = i / 10;
    const h = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(horiz === 'x' ? -1 : 0, v, horiz === 'x' ? 0 : -1), new THREE.Vector3(horiz === 'x' ? 1 : 0, v, horiz === 'x' ? 0 : 1)]);
    const w = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(horiz === 'x' ? v : 0, 0, horiz === 'x' ? 0 : v), new THREE.Vector3(horiz === 'x' ? v : 0, 2, horiz === 'x' ? 0 : v)]);
    const l1 = new THREE.Line(h, i % 5 ? mat : mat5), l2 = new THREE.Line(w, i % 5 ? mat : mat5);
    l1.renderOrder = l2.renderOrder = 9;
    g.add(l1, l2);
  }
  return g;
}
function marker(p, color = 0x00ff66) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.012), new THREE.MeshBasicMaterial({ color, depthTest: false }));
  m.position.fromArray(p);
  m.renderOrder = 10;
  scene.add(m);
}
function bone(a, b, color = 0x00ff66) {
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...a), new THREE.Vector3(...b)]), new THREE.LineBasicMaterial({ color, depthTest: false }));
  l.renderOrder = 10;
  scene.add(l);
}
function drawSkeleton(L, color) {
  for (const s of [1, -1]) {
    const m = (p) => [p[0] * s, p[1], p[2]];
    bone(m(L.S), m(L.E), color); bone(m(L.E), m(L.W), color); bone(m(L.H), m(L.K), color); bone(m(L.K), m(L.A), color);
    for (const k of ['S', 'E', 'W', 'H', 'K', 'A']) marker(m(L[k]), color);
  }
  for (const y of L.trunk) bone([-0.3, y, 0], [0.3, y, 0], color);
}

// ------------------------------------------------------------------ load
async function loadBody() {
  const B = BODIES[sex];
  const g = await loader.loadAsync(B.file);
  let mesh;
  g.scene.traverse((o) => { if (o.isMesh) mesh = o; });
  mesh.updateMatrixWorld(true);
  const geo = mesh.geometry;
  geo.applyMatrix4(mesh.matrixWorld);
  geo.computeBoundingBox();
  const bb = geo.boundingBox, k = B.height / (bb.max.y - bb.min.y);
  geo.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
  geo.scale(k, k, k);
  if (!geo.attributes.normal) geo.computeVertexNormals();
  return geo;
}
async function loadZA() {
  const [mus, skel] = await Promise.all([loader.loadAsync('/models/muscular.glb'), loader.loadAsync('/models/skeletal.glb')]);
  const root = new THREE.Group();
  root.add(skel.scene, mus.scene);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  const s = 1.75 / size.y;
  root.scale.setScalar(s);
  root.position.set(-c.x * s, -box.min.y * s, -c.z * s);
  root.updateMatrixWorld(true);
  return { root, mus: mus.scene };
}

// ------------------------------------------------------------------ geometry helpers
const V = (a) => new THREE.Vector3(...a);
function segInfo(p, a, b) {
  const ab = b.clone().sub(a), t = p.clone().sub(a).dot(ab) / ab.lengthSq();
  const c = a.clone().addScaledVector(ab, t);
  return { t, d: p.distanceTo(c), c };
}
/** Which part of the body a point belongs to: 'armU' | 'armF' | 'legU' | 'legL' | 'trunk'. p has x >= 0 (mirrored). */
function partOf(p, L) {
  const S = V(L.S), E = V(L.E), W = V(L.W), H = V(L.H), K = V(L.K), A = V(L.A);
  const u = segInfo(p, S, E), f = segInfo(p, E, W);
  if (f.t >= 0 && f.d < L.rArm[1] * (f.t > 1 ? 1.5 : 1)) return ['armF', f];
  if (u.t <= 1 && u.d < L.rArm[0] && (u.t > L.armFree || p.x > S.x + L.shoulderOut)) {
    // towards the armpit the arm is thinner on its inner side: what lies further in is the flank
    const dx = E.x - S.x, dy = E.y - S.y, len = Math.hypot(dx, dy);
    const inner = ((p.x - u.c.x) * dy - (p.y - u.c.y) * dx) / len;
    if (!(u.t < 0.5 && inner > lerp(L.pit ?? 0.045, L.rArm[0], Math.max(0, u.t) / 0.5))) return ['armU', u];
  }
  if (p.y < L.crotch) {
    const th = segInfo(p, H, K), sh = segInfo(p, K, A);
    return sh.t >= 0 ? ['legL', sh] : ['legU', th];
  }
  return ['trunk', null];
}
function frame(a, b) {
  const u = b.clone().sub(a).normalize();
  const f = new THREE.Vector3(0, 0, 1).addScaledVector(u, -u.z).normalize();
  const s = new THREE.Vector3().crossVectors(u, f);
  return { u, f, s };
}
const lerp = (a, b, t) => a + (b - a) * t;
function piecewise(xs, ys, x) {
  if (x <= xs[0]) return ys[0] + (x - xs[0]) * ((ys[1] - ys[0]) / (xs[1] - xs[0]));
  for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return lerp(ys[i - 1], ys[i], (x - xs[i - 1]) / (xs[i] - xs[i - 1]));
  const n = xs.length - 1;
  return ys[n] + (x - xs[n]) * ((ys[n] - ys[n - 1]) / (xs[n] - xs[n - 1]));
}

const SEG = { armU: ['S', 'E'], armF: ['E', 'W'], legU: ['H', 'K'], legL: ['K', 'A'] };
/** Profiles of a point cloud given its landmarks: trunk half width / depth by height, limb radius along each segment. */
function profiles(points, L) {
  const NB = 60, y0 = L.crotch - 0.12, y1 = L.trunk[L.trunk.length - 1];
  const trunk = Array.from({ length: NB }, () => ({ w: 0, zmin: 1e9, zmax: -1e9 }));
  const NS = 12;
  const limb = {}, frames = {};
  for (const k in SEG) { limb[k] = new Float32Array(12 * NS); frames[k] = frame(V(L[SEG[k][0]]), V(L[SEG[k][1]])); }
  const sector = (part, r) => { const fr = frames[part]; return Math.floor(((Math.atan2(r.dot(fr.s), r.dot(fr.f)) / (2 * Math.PI) + 1) % 1) * NS) % NS; };
  const p = new THREE.Vector3(), r = new THREE.Vector3();
  for (let i = 0; i < points.length; i += 3) {
    p.set(Math.abs(points[i]), points[i + 1], points[i + 2]);
    const [part, info] = partOf(p, L);
    if (part === 'trunk') {
      const b = Math.floor(((p.y - y0) / (y1 - y0)) * NB);
      if (b < 0 || b >= NB) continue;
      const s = trunk[b];
      if (p.x > s.w) s.w = p.x;
      if (p.z < s.zmin) s.zmin = p.z;
      if (p.z > s.zmax) s.zmax = p.z;
    } else {
      const b = Math.floor(THREE.MathUtils.clamp(info.t, 0, 0.999) * 12) * NS + sector(part, r.copy(p).sub(info.c));
      if (info.d > limb[part][b]) limb[part][b] = info.d;
    }
  }
  // smooth, fill gaps
  for (const k in limb) {
    const a = limb[k];
    for (let b = 0; b < 12; b++) {
      let m = 0, n = 0;
      for (let j = 0; j < NS; j++) if (a[b * NS + j]) { m += a[b * NS + j]; n++; }
      for (let j = 0; j < NS; j++) if (!a[b * NS + j]) a[b * NS + j] = n ? m / n : 0.05;
    }
    for (let pass = 0; pass < 2; pass++) {
      const c = a.slice();
      for (let b = 0; b < 12; b++) for (let j = 0; j < NS; j++) {
        const bl = Math.max(0, b - 1), bh = Math.min(11, b + 1);
        a[b * NS + j] = (c[b * NS + j] * 4 + c[b * NS + ((j + 1) % NS)] + c[b * NS + ((j + NS - 1) % NS)] + c[bl * NS + j] + c[bh * NS + j]) / 8;
      }
    }
  }
  for (let i = 0; i < NB; i++) if (!trunk[i].w) trunk[i] = trunk[i - 1] || { w: 0.1, zmin: -0.1, zmax: 0.1 };
  const at = (y) => trunk[THREE.MathUtils.clamp(Math.floor(((y - y0) / (y1 - y0)) * NB), 0, NB - 1)];
  const rad = (part, t, rv) => limb[part][Math.floor(THREE.MathUtils.clamp(t, 0, 0.999) * 12) * NS + sector(part, rv)];
  return { at, rad };
}

// ------------------------------------------------------------------ main
const bodyGeo = await loadBody();
const za = await loadZA();
const LA = BODIES[sex].landmarks, LB = ZA.landmarks;

// Z-Anatomy muscle points with their group
const pts = [], grp = [];
const tmp = new THREE.Vector3();
const unmatched = new Set(), rect = new THREE.Box3();
const items = [];
za.mus.traverse((o) => {
  if (!o.isMesh) return;
  const matName = o.material?.name || '';
  if (/Fascia|Bursa|Ligament|capsule|Cartilage/i.test(matName)) return;
  const raw = o.userData.za_name || o.userData.name || o.parent?.userData.za_name || o.parent?.userData.name || o.name;
  const { part, group } = parseName(raw);
  let id = groupOf(group, part);
  if (!id) { unmatched.add(group); return; }
  const tendon = /Tendon/i.test(matName);
  if (tendon && id === 'lats') id = 'lowerback'; // the broad tendon sheet of the lats covers the loin
  else if (tendon && !/^(Calcaneal|Quadriceps|Iliotibial)/i.test(group) && id !== 'abs') return;
  items.push({ o, id, group });
  if (/^Rectus abdominis/i.test(group)) rect.expandByObject(o);
});
for (const { o, id, group } of items) {
  const pos = o.geometry.attributes.position, gi = GROUPS.findIndex((g) => g.id === id) + 1;
  for (let i = 0; i < pos.count; i += 2) {
    tmp.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
    // the tendon sheet of the obliques runs over the rectus abdominis: leave that to the abs
    if (id === 'obliques' && Math.abs(tmp.x) < rect.max.x + 0.005 && tmp.y > rect.min.y && tmp.y < rect.max.y && tmp.z > 0) continue;
    pts.push(tmp.x, tmp.y, tmp.z);
    grp.push(gi);
  }
}
log('ZA points', grp.length, 'unmatched muscles:', [...unmatched].slice(0, 400).join(', '));

const CELL = 0.02;
const cells = new Map();
const keyOf = (x, y, z) => ((Math.floor(x / CELL) + 512) << 20) | ((Math.floor(y / CELL) + 16) << 10) | (Math.floor(z / CELL) + 512);
for (let i = 0; i < grp.length; i++) {
  const k = keyOf(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]);
  let a = cells.get(k);
  if (!a) cells.set(k, (a = []));
  a.push(i);
}
function nearestGroup(x, y, z, maxD) {
  let best = maxD * maxD, g = 0;
  const R = Math.ceil(maxD / CELL);
  const cx0 = Math.floor(x / CELL), cy0 = Math.floor(y / CELL), cz0 = Math.floor(z / CELL);
  for (let r = 0; r <= R; r++) {
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) {
      if (Math.max(Math.abs(i), Math.abs(j), Math.abs(k)) !== r) continue;
      const a = cells.get(((cx0 + i + 512) << 20) | ((cy0 + j + 16) << 10) | (cz0 + k + 512));
      if (!a) continue;
      for (const n of a) {
        const dx = pts[n * 3] - x, dy = pts[n * 3 + 1] - y, dz = pts[n * 3 + 2] - z, d = dx * dx + dy * dy + dz * dz;
        if (d < best) { best = d; g = grp[n]; }
      }
    }
    if (g && Math.sqrt(best) < (r - 0.0) * CELL) break;
  }
  return g;
}

const PA = profiles(bodyGeo.attributes.position.array, LA);
const PB = profiles(pts, LB);

const pos = bodyGeo.attributes.position;
const ids = new Uint8Array(pos.count);
const p = new THREE.Vector3(), out = new THREE.Vector3();
const PUSH = +(q.get('push') || 1.0);
const nrm = bodyGeo.attributes.normal, QUADS = GROUPS.findIndex((g) => g.id === 'quads') + 1, HAMS = GROUPS.findIndex((g) => g.id === 'hamstrings') + 1;
const mapped = show === 'mapped' ? [] : null;
for (let i = 0; i < pos.count; i++) {
  const sx = pos.getX(i) < 0 ? -1 : 1;
  p.set(Math.abs(pos.getX(i)), pos.getY(i), pos.getZ(i));
  if (p.y > LA.chin || p.y < LA.A[1] - 0.01) continue; // head, feet
  const [part, info] = partOf(p, LA);
  if (part === 'trunk') {
    const yb = piecewise(LA.trunk, LB.trunk, p.y);
    const a = PA.at(p.y), b = PB.at(yb);
    const za0 = (a.zmin + a.zmax) / 2, zb0 = (b.zmin + b.zmax) / 2;
    out.set((p.x * b.w) / a.w * PUSH, yb, zb0 + ((p.z - za0) * (b.zmax - b.zmin)) / (a.zmax - a.zmin) * PUSH);
  } else {
    if (part === 'armF' && info.t > LA.handT) continue; // hand
    const [ka, kb] = SEG[part];
    const a0 = V(LA[ka]), a1 = V(LA[kb]), b0 = V(LB[ka]), b1 = V(LB[kb]);
    const fa = frame(a0, a1), fb = frame(b0, b1);
    const r = p.clone().sub(info.c);
    const rb = fb.f.clone().multiplyScalar(r.dot(fa.f)).addScaledVector(fb.s, r.dot(fa.s));
    const k = (PB.rad(part, info.t, rb) / PA.rad(part, info.t, r)) * PUSH;
    out.copy(b0).addScaledVector(b1.clone().sub(b0), info.t).addScaledVector(fb.f, r.dot(fa.f) * k).addScaledVector(fb.s, r.dot(fa.s) * k);
  }
  ids[i] = nearestGroup(out.x, out.y, out.z, 0.09);
  // skin that faces straight forward on the lower two thirds of the thigh lies over the quadriceps
  if (part === 'legU' && info.t > 0.3 && info.t < 1 && nrm.getZ(i) > lerp(0.55, 0.25, Math.min(1, (info.t - 0.3) / 0.5))) ids[i] = QUADS;
  if (mapped) mapped.push(out.x * sx, out.y, out.z);
  void sx;
}

// smooth: a vertex takes the group most of its neighbours have (removes speckle at the borders)
const index = bodyGeo.index.array;
const nb = Array.from({ length: pos.count }, () => []);
for (let i = 0; i < index.length; i += 3) {
  const a = index[i], b = index[i + 1], c = index[i + 2];
  nb[a].push(b, c); nb[b].push(a, c); nb[c].push(a, b);
}
for (let pass = 0; pass < 5; pass++) {
  const next = ids.slice();
  const count = new Uint16Array(GROUPS.length + 1);
  for (let i = 0; i < pos.count; i++) {
    count.fill(0);
    for (const n of nb[i]) count[ids[n]]++;
    let best = ids[i], bc = count[ids[i]] + 1;
    for (let g = 0; g < count.length; g++) if (count[g] > bc) { bc = count[g]; best = g; }
    next[i] = best;
  }
  ids.set(next);
}

// islands: a small patch of a group away from its main area takes the group around it
for (let round = 0; round < 3; round++) {
  const comp = new Int32Array(pos.count).fill(-1), sizes = [], labels = [];
  for (let i = 0; i < pos.count; i++) {
    if (comp[i] !== -1) continue;
    const c = sizes.length, stack = [i];
    comp[i] = c;
    let n = 0;
    while (stack.length) {
      const v = stack.pop();
      n++;
      for (const w of nb[v]) if (comp[w] === -1 && ids[w] === ids[i]) { comp[w] = c; stack.push(w); }
    }
    sizes.push(n);
    labels.push(ids[i]);
  }
  const largest = new Map();
  sizes.forEach((n, c) => largest.set(labels[c], Math.max(largest.get(labels[c]) || 0, n)));
  const small = sizes.map((n, c) => n < 0.3 * largest.get(labels[c]));
  const vote = sizes.map(() => new Map());
  for (let i = 0; i < pos.count; i++) {
    if (!small[comp[i]]) continue;
    for (const w of nb[i]) if (comp[w] !== comp[i] && !small[comp[w]]) vote[comp[i]].set(ids[w], (vote[comp[i]].get(ids[w]) || 0) + 1);
  }
  let changed = 0;
  const to = vote.map((m) => { let best = -1, bc = 0; for (const [g, n] of m) if (n > bc) { bc = n; best = g; } return best; });
  for (let i = 0; i < pos.count; i++) if (small[comp[i]] && to[comp[i]] >= 0) { ids[i] = to[comp[i]]; changed++; }
  if (!changed) break;
}

// the thigh rule once more: the clean-up above may hand a front patch back to the inner thigh
for (let i = 0; i < pos.count; i++) {
  if (!ids[i]) continue;
  p.set(Math.abs(pos.getX(i)), pos.getY(i), pos.getZ(i));
  if (p.y >= LA.crotch || p.y < LA.K[1]) continue;
  const [part, info] = partOf(p, LA);
  if (part === 'legU' && info.t > 0.3 && info.t < 1 && nrm.getZ(i) > lerp(0.55, 0.25, Math.min(1, (info.t - 0.3) / 0.5))) ids[i] = QUADS;
  if (part === 'legU' && info.t > 0.34 && info.t < 0.97 && nrm.getZ(i) < -0.5) ids[i] = HAMS;
}
// trunk muscles do not reach down the arm, and the lats end at the loin
const gid = (id) => GROUPS.findIndex((g) => g.id === id) + 1;
const TRUNK = new Set(['chest', 'lats', 'midback', 'obliques', 'abs', 'lowerback', 'traps', 'neck'].map(gid));
for (let i = 0; i < pos.count; i++) {
  if (!ids[i]) continue;
  p.set(Math.abs(pos.getX(i)), pos.getY(i), pos.getZ(i));
  const [part, info] = partOf(p, LA);
  if (TRUNK.has(ids[i]) && ((part === 'armU' && info.t > 0.18) || part === 'armF')) ids[i] = part === 'armF' ? gid('forearms') : nrm.getZ(i) > 0 ? gid('biceps') : gid('triceps');
  // arms held away from the body: past this point along the upper arm nothing of the trunk is near
  const ua = segInfo(p, V(LA.S), V(LA.E));
  if (TRUNK.has(ids[i]) && ua.t > (LA.armClear ?? 9) && ua.t <= 1.05 && ua.d < LA.rArm[0] * 1.3) ids[i] = nrm.getZ(i) > 0 ? gid('biceps') : gid('triceps');
  // above the waist the lower back is the two columns beside the spine; what lies further out is the lats
  if (ids[i] === gid('lowerback') && part === 'trunk' && p.y > LA.trunk[1] + 0.06 && p.x > 0.065) ids[i] = gid('lats');
  if (ids[i] === gid('lats') && part === 'trunk' && p.y < LA.trunk[1] - 0.03) ids[i] = gid('lowerback');
}

// ------------------------------------------------------------------ show
const PAL = [0x777777, 0xe6194b, 0xf58231, 0xffe119, 0xbfef45, 0x3cb44b, 0x42d4f4, 0x4363d8, 0x911eb4, 0xf032e6, 0xa9a9a9, 0x9a6324, 0x800000, 0x808000, 0x469990, 0x000075, 0xfabed4, 0xaaffc3, 0xdcbeff];
if (show === 'za' || show === 'zagrid') {
  za.root.traverse((o) => { if (o.isMesh) { const n = o.material?.name || ''; o.visible = !/Fascia|Bursa/i.test(n); o.material = new THREE.MeshStandardMaterial({ color: /Bone|Suture|Teeth|Dentine|Cartilage/i.test(n) ? 0xcfc8b8 : 0xb04030, roughness: 0.6 }); } });
  scene.add(za.root);
  drawSkeleton(LB, 0x00ff66);
  scene.add(grid());
} else if (show === 'mapped') {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(mapped, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0x33ff88, size: 2, sizeAttenuation: false })));
  za.root.traverse((o) => { if (o.isMesh) { const n = o.material?.name || ''; o.visible = !/Fascia|Bursa/i.test(n); o.material = new THREE.MeshStandardMaterial({ color: 0x803020, roughness: 0.7 }); } });
  scene.add(za.root);
} else {
  const col = new Float32Array(pos.count * 3), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) { c.set(show === 'grid' ? 0x9a9da1 : PAL[ids[i]]); col.set([c.r, c.g, c.b], i * 3); }
  bodyGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  scene.add(new THREE.Mesh(bodyGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })));
  if (show === 'grid') { drawSkeleton(LA, 0x00ff66); scene.add(grid()); }
}
const counts = {};
for (const v of ids) counts[v ? GROUPS[v - 1].id : 'none'] = (counts[v ? GROUPS[v - 1].id : 'none'] || 0) + 1;
log(JSON.stringify(counts));
log(GROUPS.map((g, i) => `${g.id}=#${PAL[i + 1].toString(16).padStart(6, '0')}`).join(' '));
let b64 = '';
for (let i = 0; i < ids.length; i += 8192) b64 += String.fromCharCode(...ids.subarray(i, i + 8192));
window.__result = { count: ids.length, base64: btoa(b64), counts };
renderer.setAnimationLoop(() => renderer.render(scene, cam));
window.__ready = true;
