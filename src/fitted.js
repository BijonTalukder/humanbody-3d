// The anatomy as it is fitted inside a skin body (made by src/fit.js, baked to models/new/<sex>.fit.bin):
// reads the file and builds one mesh per muscle piece, in the order and with the names of the model.
import * as THREE from 'three';

const MAGIC = 0x31463348, MAGIC2 = 0x32463348; // 'H3F1'; 'H3F2' has, after the arm weights, one byte a vertex: how far under the skin it lies, in 0.1 mm
/** Skin that is this near solid hides what is under it: below it a muscle is left out (pieces here, pixels in the material). */
export const UNDER = 0.02;

/** { meshes, verts, origin, size, counts, pos (Uint16), arm (Uint8) } of a baked file. */
export function decodeFit(buf) {
  const dv = new DataView(buf);
  const magic = dv.getUint32(0, true), v2 = magic === MAGIC2;
  if (magic !== MAGIC && !v2) throw new Error('not a fit file');
  const meshes = dv.getUint32(4, true), verts = dv.getUint32(8, true), head = 28 + meshes * 4;
  if (buf.byteLength !== head + verts * (v2 ? 9 : 8)) throw new Error('fit file is cut short');
  return {
    meshes, verts,
    origin: [dv.getFloat32(12, true), dv.getFloat32(16, true), dv.getFloat32(20, true)], size: dv.getFloat32(24, true),
    counts: new Uint32Array(buf, 28, meshes), pos: new Uint16Array(buf, head, verts * 3), arm: new Uint8Array(buf, head + verts * 6, verts * 2),
    room: v2 ? new Uint8Array(buf, head + verts * 8, verts) : null,
  };
}

/** aTone of what is not muscle: how much of the tendon's colour it has, the rest being the muscle's. */
export const TONE = 0.5;

/** Normals of a piece of loose triangles: those of the faces, summed over the vertices that share a place. */
function smoothNormals(geo, pos, n) {
  const index = geo.index.array, slot = new Map(), at = new Uint32Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 3) {
    const key = pos[j] * 4294967296 + pos[j + 1] * 65536 + pos[j + 2]; // three 16 bit numbers: exact in a double
    let k = slot.get(key);
    if (k === undefined) slot.set(key, (k = slot.size));
    at[i] = k;
  }
  const sum = new Float32Array(slot.size * 3);
  for (let f = 0; f < index.length; f += 3) {
    const a = index[f] * 3, b = index[f + 1] * 3, c = index[f + 2] * 3;
    const ux = pos[c] - pos[b], uy = pos[c + 1] - pos[b + 1], uz = pos[c + 2] - pos[b + 2];
    const vx = pos[a] - pos[b], vy = pos[a + 1] - pos[b + 1], vz = pos[a + 2] - pos[b + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; // (c - b) x (a - b), as computeVertexNormals has it
    for (const v of [a, b, c]) { const k = at[v / 3] * 3; sum[k] += x; sum[k + 1] += y; sum[k + 2] += z; }
  }
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const k = at[i] * 3, x = sum[k], y = sum[k + 1], z = sum[k + 2], l = Math.hypot(x, y, z) || 1;
    out[i * 3] = x / l; out[i * 3 + 1] = y / l; out[i * 3 + 2] = z / l;
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(out, 3));
}

/**
 * The fitted pieces as a group.
 *   pieces: [{ name, index, count, mirrored, material, data }] in the order of the file
 *   kind: 'muscle' | 'tendon' | 'ligament' | 'cartilage' (optional; without it a piece counts as muscle)
 * A piece's positions stay as they are in the file (16 bit); its matrix puts them in the world. Pieces whose
 * mesh in the model mirrors were written mirrored and are mirrored back here, which keeps their triangles
 * facing outwards.
 *   fadeAt(x, y, z): 1 where the skin over a point fades, 0 where it stays solid (body.js). With it every vertex
 *   gets `aUnder` (that number), for the material to leave out what lies under solid skin, and a piece that lies
 *   under solid skin altogether (face, hand, foot) is not drawn and not raycast: userData.under, visible = false.
 *   The group's userData.pieces counts both: { drawn, hidden }.
 * Every vertex also gets `aTone`: 0 on a muscle, TONE on a tendon, ligament or cartilage (one material for all).
 * A piece that comes as loose triangles (no shared vertices: flat facets, which read as fur) gets normals that are
 * smooth across vertices at the same place; its vertices stay as they are, in number and order.
 * userData.ms: what each costs, { normals (computeVertexNormals), smooth }.
 */
export function buildFitted(fit, pieces, fadeAt = null) {
  if (fit.meshes !== pieces.length) throw new Error(`the fit has ${fit.meshes} pieces, the model ${pieces.length}`);
  const group = new THREE.Group();
  const [x0, y0, z0] = fit.origin, s = fit.size;
  const plain = new THREE.Matrix4().set(s, 0, 0, x0, 0, s, 0, y0, 0, 0, s, z0, 0, 0, 0, 1);
  const flip = new THREE.Matrix4().set(-s, 0, 0, x0 + s, 0, s, 0, y0, 0, 0, s, z0, 0, 0, 0, 1);
  let at = 0, hidden = 0;
  const ms = { normals: 0, smooth: 0 };
  let t0;
  pieces.forEach((p, m) => {
    const n = fit.counts[m];
    if (n !== p.count) throw new Error(`piece ${m} (${p.name}) has ${p.count} vertices, the fit ${n}`);
    const geo = new THREE.BufferGeometry();
    geo.setIndex(p.index);
    geo.setAttribute('position', new THREE.BufferAttribute(fit.pos.subarray(at * 3, (at + n) * 3), 3, true));
    geo.setAttribute('aArm', new THREE.BufferAttribute(fit.arm.subarray(at * 2, (at + n) * 2), 2, true));
    // how far under the skin each vertex lies (0..25.5 mm as 0..1): the material may swell a piece by at most that
    geo.setAttribute('aRoom', new THREE.BufferAttribute(fit.room ? fit.room.subarray(at, at + n) : new Uint8Array(n), 1, true));
    let seen = 1;
    if (fadeAt) {
      const under = new Uint8Array(n), k = s / 65535;
      seen = 0;
      for (let i = 0, j = at * 3; i < n; i++, j += 3) {
        const x = p.mirrored ? x0 + s - fit.pos[j] * k : x0 + fit.pos[j] * k;
        const w = fadeAt(x, y0 + fit.pos[j + 1] * k, z0 + fit.pos[j + 2] * k);
        if (w > seen) seen = w;
        under[i] = Math.round(w * 255);
      }
      geo.setAttribute('aUnder', new THREE.BufferAttribute(under, 1, true));
    }
    const hide = seen < UNDER;
    geo.setAttribute('aTone', new THREE.BufferAttribute(new Uint8Array(n).fill(!p.kind || p.kind === 'muscle' ? 0 : Math.round(TONE * 255)), 1, true));
    if (!hide) {
      t0 = performance.now();
      // loose triangles have about as many corners as vertices; a mesh with shared vertices some six times as many
      if (p.index.count < n * 2) { smoothNormals(geo, fit.pos.subarray(at * 3, (at + n) * 3), n); ms.smooth += performance.now() - t0; }
      else { geo.computeVertexNormals(); ms.normals += performance.now() - t0; }
    }
    const mesh = new THREE.Mesh(geo, p.material);
    mesh.name = p.name; mesh.userData = { ...(p.data || {}), under: hide };
    if (hide) { mesh.visible = false; mesh.raycast = () => {}; hidden++; } // (a raycaster does not look at `visible`)
    mesh.matrixAutoUpdate = false; mesh.matrix.copy(p.mirrored ? flip : plain);
    mesh.frustumCulled = false; // it moves on the GPU
    group.add(mesh);
    at += n;
  });
  group.userData.pieces = { drawn: pieces.length - hidden, hidden };
  group.userData.ms = { normals: +ms.normals.toFixed(1), smooth: +ms.smooth.toFixed(1) };
  return group;
}
