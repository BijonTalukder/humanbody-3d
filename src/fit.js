// Fits the anatomy figure (Z-Anatomy: slim, arms hanging) inside a skin body (a broad sculpt in an A-pose).
// Pure functions over typed arrays, no scene access: the same code runs in the bake (tools/bake-fit.mjs
// receives its result) and in the checks.
//
//   1. pose:   every vertex is carried by the bones of its segment (trunk column, upper arm, forearm, hand,
//              thigh, shin, foot) from the anatomy figure's landmarks to the body's, blended across joints.
//   2. girth:  per segment a table over (place along the bone, angle round it) of the skin's radius and of the
//              anatomy's outer radius; every cross-section is scaled by their ratio, deep layers in proportion.
//   3. settle: what is left is evened out against the skin itself: the outer surface is brought to a few
//              millimetres under the skin, and no vertex is left outside it.
//   4. relax:  steps 2 and 3 move neighbouring vertices by different amounts, which crumples a piece (its
//              triangles meet at sharp angles that the source does not have). How far each vertex has gone since
//              step 1 is evened out over the piece's own surface, what that brings out is taken back in as a
//              smooth dent, and the check of step 3 runs again.
//
// Coordinates: metres, y up, the figure faces +z. Landmarks are those of src/bodies.js (right half, x > 0).

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
/** 0 at a, 1 at b (a may be greater than b) */
const smooth = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export const SEG = { column: 0, upper: 1, fore: 2, hand: 3, thigh: 4, shin: 5, foot: 6 };
const NSEG = 7;
const ARM_FROM = 0.004; // skin with more of the arm's motion than this (aArm.x) is past the shoulder joint: arm, not trunk
/** Muscles that run from the trunk to the upper arm: carried partly by each. */
export const SPANS_SHOULDER = /^(Deltoid|Pectoralis major|Latissimus dorsi|Teres major|Teres minor|Infraspinatus|Supraspinatus|Subscapularis)/i;

// ---------------------------------------------------------------- bones
/** A bone from a to b with a frame across it: `front` faces +z as far as the bone allows, `out` away from the body. */
function bone(a, b) {
  const d = sub(b, a), len = Math.hypot(d[0], d[1], d[2]), ax = [d[0] / len, d[1] / len, d[2] / len];
  const front = norm([-ax[2] * ax[0], -ax[2] * ax[1], 1 - ax[2] * ax[2]]);
  const out = cross(front, ax);
  return { a, b, len, ax, front, out };
}
/** The landmarks as bones, with the points past wrist and ankle that the hand and foot run to. */
function skeleton(L) {
  const upper = bone(L.S, L.E), fore = bone(L.E, L.W), thigh = bone(L.H, L.K), shin = bone(L.K, L.A);
  return { L, upper, fore, thigh, shin };
}
/** Carries a point from one bone to another: along the axis by the ratio of the lengths, across it by the smallest turn. */
function carrier(from, to, twist = 0, t0 = 0, t1 = 1) {
  const v = cross(from.ax, to.ax), c = dot(from.ax, to.ax), k = 1 / (1 + c);
  // R = I + [v]x + [v]x^2 / (1 + c)
  const R = [
    1 - k * (v[1] * v[1] + v[2] * v[2]), k * v[0] * v[1] - v[2], k * v[0] * v[2] + v[1],
    k * v[0] * v[1] + v[2], 1 - k * (v[0] * v[0] + v[2] * v[2]), k * v[1] * v[2] - v[0],
    k * v[0] * v[2] - v[1], k * v[1] * v[2] + v[0], 1 - k * (v[0] * v[0] + v[1] * v[1]),
  ];
  const s = to.len / from.len - 1;
  return (x, y, z, o) => {
    x -= from.a[0]; y -= from.a[1]; z -= from.a[2];
    const t = (x * from.ax[0] + y * from.ax[1] + z * from.ax[2]) * s; // the stretch along the axis
    x += from.ax[0] * t; y += from.ax[1] * t; z += from.ax[2] * t;
    let X = R[0] * x + R[1] * y + R[2] * z, Y = R[3] * x + R[4] * y + R[5] * z, Z = R[6] * x + R[7] * y + R[8] * z;
    if (twist) { // turned round the bone, more and more from t0 to t1 along it (the forearm from palm forward to palm in)
      const a = to.ax, s2 = X * a[0] + Y * a[1] + Z * a[2], ang = twist * smooth(s2 / to.len, t0, t1), c = Math.cos(ang), sn = Math.sin(ang);
      const px = X - a[0] * s2, py = Y - a[1] * s2, pz = Z - a[2] * s2;
      const qx = a[1] * pz - a[2] * py, qy = a[2] * px - a[0] * pz, qz = a[0] * py - a[1] * px;
      X = a[0] * s2 + c * px + sn * qx; Y = a[1] * s2 + c * py + sn * qy; Z = a[2] * s2 + c * pz + sn * qz;
    }
    o[0] = to.a[0] + X; o[1] = to.a[1] + Y; o[2] = to.a[2] + Z;
  };
}
/** Where a point lies by a bone: t along it (0..1 between its ends), d from its axis. */
function along(B, x, y, z) {
  x -= B.a[0]; y -= B.a[1]; z -= B.a[2];
  const s = x * B.ax[0] + y * B.ax[1] + z * B.ax[2];
  return { t: s / B.len, s, d: Math.hypot(x - B.ax[0] * s, y - B.ax[1] * s, z - B.ax[2] * s) };
}

/** Monotone cubic through (xs, ys), straight beyond the ends. */
function curve(xs, ys) {
  const n = xs.length, d = [], m = new Array(n);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  return (x) => {
    if (x <= xs[0]) return ys[0] + (x - xs[0]) * m[0];
    if (x >= xs[n - 1]) return ys[n - 1] + (x - xs[n - 1]) * m[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}
/** Straight lines through (xs, ys), level beyond the ends. */
function lines(xs, ys) {
  return (x) => {
    if (x <= xs[0]) return ys[0];
    for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return ys[i - 1] + ((ys[i] - ys[i - 1]) * (x - xs[i - 1])) / (xs[i] - xs[i - 1]);
    return ys[ys.length - 1];
  };
}

// ---------------------------------------------------------------- nearest skin vertex
/** A grid over points for nearest-point queries. */
export function grid(pos, count = pos.length / 3, first = 0, cell = 0.012) {
  let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
  for (let i = first; i < first + count; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  const nx = Math.floor((x1 - x0) / cell) + 1, ny = Math.floor((y1 - y0) / cell) + 1, nz = Math.floor((z1 - z0) / cell) + 1;
  const at = new Uint32Array(nx * ny * nz + 1), cellOf = new Uint32Array(count);
  for (let i = 0; i < count; i++) {
    const j = (first + i) * 3;
    const c = (Math.floor((pos[j] - x0) / cell) * ny + Math.floor((pos[j + 1] - y0) / cell)) * nz + Math.floor((pos[j + 2] - z0) / cell);
    cellOf[i] = c; at[c + 1]++;
  }
  for (let c = 0; c < at.length - 1; c++) at[c + 1] += at[c];
  const fill = at.slice(0, -1), items = new Uint32Array(count);
  for (let i = 0; i < count; i++) items[fill[cellOf[i]]++] = first + i;
  /** Index of the nearest point within `reach`, or -1; its distance is left in `nearest.d`. */
  const nearest = (x, y, z, reach = 0.09) => {
    const cx = Math.floor((x - x0) / cell), cy = Math.floor((y - y0) / cell), cz = Math.floor((z - z0) / cell);
    let best = -1, bd = reach * reach;
    const rings = Math.ceil(reach / cell);
    for (let r = 0; r <= rings; r++) {
      if (best >= 0 && (r - 1) * cell > Math.sqrt(bd)) break;
      for (let a = cx - r; a <= cx + r; a++) {
        if (a < 0 || a >= nx) continue;
        const ea = a === cx - r || a === cx + r;
        for (let b = cy - r; b <= cy + r; b++) {
          if (b < 0 || b >= ny) continue;
          const eb = ea || b === cy - r || b === cy + r;
          for (let c = cz - r; c <= cz + r; c += eb ? 1 : 2 * r || 1) { // only the shell of the cube
            if (c < 0 || c >= nz) continue;
            const k = (a * ny + b) * nz + c;
            for (let q = at[k]; q < at[k + 1]; q++) {
              const j = items[q] * 3, dx = pos[j] - x, dy = pos[j + 1] - y, dz = pos[j + 2] - z, d = dx * dx + dy * dy + dz * dz;
              if (d < bd) { bd = d; best = items[q]; }
            }
          }
        }
      }
    }
    nearest.d = Math.sqrt(bd);
    return best;
  };
  /** Calls f(index, squared distance) for every point within `reach`. */
  const around = (x, y, z, reach, f) => {
    const a0 = Math.max(0, Math.floor((x - reach - x0) / cell)), a1 = Math.min(nx - 1, Math.floor((x + reach - x0) / cell));
    const b0 = Math.max(0, Math.floor((y - reach - y0) / cell)), b1 = Math.min(ny - 1, Math.floor((y + reach - y0) / cell));
    const c0 = Math.max(0, Math.floor((z - reach - z0) / cell)), c1 = Math.min(nz - 1, Math.floor((z + reach - z0) / cell));
    const r2 = reach * reach;
    for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) for (let c = c0; c <= c1; c++) {
      const k = (a * ny + b) * nz + c;
      for (let q = at[k]; q < at[k + 1]; q++) {
        const j = items[q] * 3, dx = pos[j] - x, dy = pos[j + 1] - y, dz = pos[j + 2] - z, d = dx * dx + dy * dy + dz * dz;
        if (d < r2) f(items[q], d);
      }
    }
  };
  return { nearest, around, box: [x0, y0, z0, x1, y1, z1] };
}

/**
 * The skin as the fit and the checks see it: the body and the head are two open shells that overlap at the
 * neck, so a point there is asked of both and the reading that is further inside counts.
 *   skin: { pos, nrm, headStart } - vertices of the body, then of the head, with their normals
 */
export function skinField(skin) {
  const n = skin.pos.length / 3, hs = skin.headStart ?? n;
  // two grids per shell: a fine one for what is near, a coarse one for the few that are asked from deep inside
  const two = (count, first) => {
    const fine = grid(skin.pos, count, first, 0.015), coarse = grid(skin.pos, count, first, 0.045);
    const b = fine.box;
    const nearest = (x, y, z, reach) => {
      nearest.d = reach;
      if (x < b[0] - reach || x > b[3] + reach || y < b[1] - reach || y > b[4] + reach || z < b[2] - reach || z > b[5] + reach) return -1;
      let i = fine.nearest(x, y, z, Math.min(reach, 0.03)); nearest.d = fine.nearest.d;
      if (i < 0 && reach > 0.03) { i = coarse.nearest(x, y, z, reach); nearest.d = coarse.nearest.d; }
      return i;
    };
    return { nearest, fine };
  };
  const body = two(hs, 0), head = hs < n ? two(n - hs, hs) : null;
  const { pos, nrm } = skin;
  const side = (i, x, y, z) => (x - pos[i * 3]) * nrm[i * 3] + (y - pos[i * 3 + 1]) * nrm[i * 3 + 1] + (z - pos[i * 3 + 2]) * nrm[i * 3 + 2];
  /** Signed distance to the skin (negative inside); the vertex it was read from is left in `signed.i`. */
  const signed = (x, y, z, reach = 0.09) => {
    const a = body.nearest(x, y, z, reach), da = body.nearest.d;
    const b = head ? head.nearest(x, y, z, reach) : -1, db = head ? head.nearest.d : 0;
    if (a < 0 && b < 0) { signed.i = -1; signed.d = reach; return -reach; }
    let i = b < 0 || (a >= 0 && da <= db) ? a : b;
    let s = side(i, x, y, z);
    signed.d = Math.min(a < 0 ? 9 : da, b < 0 ? 9 : db);
    if (a >= 0 && b >= 0 && Math.abs(da - db) < 0.015) { // where the shells overlap: the one that has it further inside
      const o = i === a ? b : a, so = side(o, x, y, z);
      if (so < s) { s = so; i = o; }
    }
    signed.i = i;
    return s;
  };
  /**
   * The same, evened out over the skin round the point (a patch of radius h), so that it changes smoothly from
   * one skin vertex to the next: leaves the distance in `.d`, the normal in `.n`, the nearest vertex in `.i`,
   * and the mean of `field` (a number per skin vertex) in `.e`. False if no skin is near.
   */
  const N = [0, 0, 0];
  const patch = (x, y, z, reach, field = null, h = 0.012) => {
    const s = signed(x, y, z, reach), i = signed.i;
    patch.i = i; patch.d = s; patch.n = N; patch.e = 0;
    if (i < 0) return false;
    const ax = nrm[i * 3], ay = nrm[i * 3 + 1], az = nrm[i * 3 + 2];
    const qx = x - ax * s, qy = y - ay * s, qz = z - az * s, h2 = h * h;
    let sw = 0, sd = 0, se = 0, nx = 0, ny = 0, nz = 0;
    (i < hs ? body : head).fine.around(qx, qy, qz, h, (j, d2) => {
      const bx = nrm[j * 3], by = nrm[j * 3 + 1], bz = nrm[j * 3 + 2];
      if (ax * bx + ay * by + az * bz < 0.2) return; // another surface that happens to be near
      const w = (1 - d2 / h2) ** 2;
      sw += w; nx += w * bx; ny += w * by; nz += w * bz;
      sd += w * ((x - pos[j * 3]) * bx + (y - pos[j * 3 + 1]) * by + (z - pos[j * 3 + 2]) * bz);
      if (field) se += w * field[j];
    });
    if (sw < 1e-6) { N[0] = ax; N[1] = ay; N[2] = az; patch.e = field ? field[i] : 0; return true; }
    const l = Math.hypot(nx, ny, nz) || 1;
    N[0] = nx / l; N[1] = ny / l; N[2] = nz / l; patch.d = sd / sw; patch.e = se / sw;
    return true;
  };
  return { signed, patch };
}

// ---------------------------------------------------------------- inside and outside, for certain
/**
 * The skin as a field of signed distances on a grid (negative inside). The nearest skin vertex and its normal
 * tell inside from outside well on open surface, but not in a fold or a gap (the armpit, between the fingers,
 * between the thighs): there a point in the air can lie "behind" the nearest vertex. Here the sign comes from
 * the space itself: what can be reached from outside the figure without crossing the skin is outside.
 *   skin: { pos, idx }; h: spacing of the grid. Returns { at(x, y, z), grad(x, y, z, out), inside (m3) }.
 */
export function skinSdf(skin, h = 0.004, pad = 0.03) {
  const P = skin.pos, I = skin.idx, sv = P.length / 3;
  let x0 = 9, y0 = 9, z0 = 9, x1 = -9, y1 = -9, z1 = -9;
  for (let i = 0; i < sv; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  x0 -= pad; y0 -= pad; z0 -= pad;
  const nx = Math.ceil((x1 + pad - x0) / h) + 1, ny = Math.ceil((y1 + pad - y0) / h) + 1, nz = Math.ceil((z1 + pad - z0) / h) + 1, N = nx * ny * nz;
  const BIG = 1e3, D = new Float32Array(N).fill(BIG), side = new Int8Array(N);
  const band = 2.5 * h;
  // exact distances near the surface
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ax = P[a], ay = P[a + 1], az = P[a + 2], bx = P[b], by = P[b + 1], bz = P[b + 2], cx = P[c], cy = P[c + 1], cz = P[c + 2];
    const abx = bx - ax, aby = by - ay, abz = bz - az, acx = cx - ax, acy = cy - ay, acz = cz - az;
    const nX = aby * acz - abz * acy, nY = abz * acx - abx * acz, nZ = abx * acy - aby * acx;
    const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - band - x0) / h)), i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) + band - x0) / h));
    const j0 = Math.max(0, Math.ceil((Math.min(ay, by, cy) - band - y0) / h)), j1 = Math.min(ny - 1, Math.floor((Math.max(ay, by, cy) + band - y0) / h));
    const k0 = Math.max(0, Math.ceil((Math.min(az, bz, cz) - band - z0) / h)), k1 = Math.min(nz - 1, Math.floor((Math.max(az, bz, cz) + band - z0) / h));
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) {
      const px = x0 + i * h, py = y0 + j * h, pz = z0 + k * h;
      // closest point of the triangle (Ericson, Real-Time Collision Detection)
      const apx = px - ax, apy = py - ay, apz = pz - az;
      const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
      let qx, qy, qz;
      if (d1 <= 0 && d2 <= 0) { qx = ax; qy = ay; qz = az; } else {
        const bpx = px - bx, bpy = py - by, bpz = pz - bz;
        const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
        if (d3 >= 0 && d4 <= d3) { qx = bx; qy = by; qz = bz; } else {
          const vc = d1 * d4 - d3 * d2;
          if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); qx = ax + abx * v; qy = ay + aby * v; qz = az + abz * v; } else {
            const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
            const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
            if (d6 >= 0 && d5 <= d6) { qx = cx; qy = cy; qz = cz; } else {
              const vb = d5 * d2 - d1 * d6;
              if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); qx = ax + acx * w; qy = ay + acy * w; qz = az + acz * w; } else {
                const va = d3 * d6 - d5 * d4;
                if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6)); qx = bx + (cx - bx) * w; qy = by + (cy - by) * w; qz = bz + (cz - bz) * w; } else {
                  const den = 1 / (va + vb + vc), v = vb * den, w = vc * den;
                  qx = ax + abx * v + acx * w; qy = ay + aby * v + acy * w; qz = az + abz * v + acz * w;
                }
              }
            }
          }
        }
      }
      const ex = px - qx, ey = py - qy, ez = pz - qz, d = ex * ex + ey * ey + ez * ez, at = (i * ny + j) * nz + k;
      if (d < D[at]) { D[at] = d; side[at] = ex * nX + ey * nY + ez * nZ >= 0 ? 1 : -1; }
    }
  }
  for (let q = 0; q < N; q++) if (D[q] < BIG) D[q] = Math.sqrt(D[q]);
  // outside: what a walk from the corner of the grid reaches without stepping on the surface
  const wall = 0.55 * h, mark = new Uint8Array(N), stack = new Int32Array(N);
  const step = [ny * nz, -ny * nz, nz, -nz, 1, -1];
  /** walks from q0 over what is marked `from` (and is no wall), marking it `to`; returns how the skin near it faces, summed */
  const walk = (q0, from, to) => {
    let top = 0, vote = 0;
    stack[top++] = q0; mark[q0] = to;
    while (top) {
      const q = stack[--top], k = q % nz, j = ((q - k) / nz) % ny, i = (q - k - j * nz) / (ny * nz);
      if (D[q] < band) vote += side[q];
      for (let e = 0; e < 6; e++) {
        if ((e === 0 && i === nx - 1) || (e === 1 && i === 0) || (e === 2 && j === ny - 1) || (e === 3 && j === 0) || (e === 4 && k === nz - 1) || (e === 5 && k === 0)) continue;
        const r = q + step[e];
        if (mark[r] === from && D[r] >= wall) { mark[r] = to; stack[top++] = r; }
      }
    }
    return vote;
  };
  const OUT = 1, IN = 2, ASKED = 3;
  walk(0, 0, OUT);
  // A hollow that is closed off but lined with skin facing into it (the mouth behind closed lips) is outside
  // as well: every pocket the walk did not reach is asked which way the skin round it faces.
  for (let q = 0; q < N; q++) if (!mark[q] && D[q] >= wall) walk(q, ASKED, walk(q, 0, ASKED) > 0 ? OUT : IN);
  let inside = 0;
  for (let q = 0; q < N; q++) {
    const neg = D[q] < wall ? side[q] < 0 : mark[q] !== OUT;
    if (neg) inside++;
    side[q] = neg ? -1 : 1;
  }
  // distances further from the surface, roughly: two sweeps that pass them on from neighbour to neighbour
  const w1 = h, w2 = h * Math.SQRT2, w3 = h * Math.sqrt(3);
  const sweep = (dir) => {
    const a0 = dir > 0 ? 0 : nx - 1, b0 = dir > 0 ? 0 : ny - 1, c0 = dir > 0 ? 0 : nz - 1;
    for (let i = a0; i >= 0 && i < nx; i += dir) for (let j = b0; j >= 0 && j < ny; j += dir) for (let k = c0; k >= 0 && k < nz; k += dir) {
      const at = (i * ny + j) * nz + k;
      let d = D[at];
      if (d <= band) continue;
      // the 13 neighbours already visited in this sweep
      for (let di = -1; di <= 0; di++) for (let dj = -1; dj <= 1; dj++) for (let dk = -1; dk <= 1; dk++) {
        if (di === 0 && (dj > 0 || (dj === 0 && dk >= 0))) continue;
        const ii = i + di * dir, jj = j + dj * dir, kk = k + dk * dir;
        if (ii < 0 || ii >= nx || jj < 0 || jj >= ny || kk < 0 || kk >= nz) continue;
        const m = Math.abs(di) + Math.abs(dj) + Math.abs(dk), v = D[(ii * ny + jj) * nz + kk] + (m === 1 ? w1 : m === 2 ? w2 : w3);
        if (v < d) d = v;
      }
      D[at] = d;
    }
  };
  sweep(1); sweep(-1);
  for (let q = 0; q < N; q++) D[q] *= side[q];
  // The same field evened out over about a centimetre. Its slope is the way in that a whole neighbourhood
  // shares: in a narrow gap (under the arm, between two fingers) the exact field sends a point to the nearer
  // wall and its neighbour to the other, which tears whatever spans the gap; this one sends both towards the
  // closed end of the gap.
  const soft = Float32Array.from(D), tmp = new Float32Array(N), R = Math.max(1, Math.round(0.008 / h));
  for (let q = 0; q < N; q++) soft[q] = clamp(soft[q], -0.06, 0.06);
  const strides = [ny * nz, nz, 1], lens = [nx, ny, nz];
  for (let pass = 0; pass < 3; pass++) for (let ax = 0; ax < 3; ax++) {
    const st = strides[ax], len = lens[ax], o1 = strides[(ax + 1) % 3], l1 = lens[(ax + 1) % 3], o2 = strides[(ax + 2) % 3], l2 = lens[(ax + 2) % 3];
    for (let a = 0; a < l1; a++) for (let b = 0; b < l2; b++) {
      const base = a * o1 + b * o2;
      let sum = 0;
      for (let k = -R; k <= R; k++) sum += soft[base + clamp(k, 0, len - 1) * st];
      for (let k = 0; k < len; k++) {
        tmp[base + k * st] = sum / (2 * R + 1);
        sum += soft[base + Math.min(len - 1, k + R + 1) * st] - soft[base + Math.max(0, k - R) * st];
      }
    }
    soft.set(tmp);
  }
  const sample = (F, x, y, z) => {
    let fx = (x - x0) / h, fy = (y - y0) / h, fz = (z - z0) / h;
    fx = clamp(fx, 0, nx - 1.001); fy = clamp(fy, 0, ny - 1.001); fz = clamp(fz, 0, nz - 1.001);
    const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz), u = fx - i, v = fy - j, w = fz - k;
    const q = (i * ny + j) * nz + k, sx = ny * nz;
    const a = F[q] * (1 - w) + F[q + 1] * w, b = F[q + nz] * (1 - w) + F[q + nz + 1] * w;
    const c = F[q + sx] * (1 - w) + F[q + sx + 1] * w, d = F[q + sx + nz] * (1 - w) + F[q + sx + nz + 1] * w;
    return (a * (1 - v) + b * v) * (1 - u) + (c * (1 - v) + d * v) * u;
  };
  /** the way out by the evened-out field, unit length; false where it is flat */
  const way = (x, y, z, o) => {
    const gx = sample(soft, x + h, y, z) - sample(soft, x - h, y, z), gy = sample(soft, x, y + h, z) - sample(soft, x, y - h, z), gz = sample(soft, x, y, z + h) - sample(soft, x, y, z - h);
    const l = Math.hypot(gx, gy, gz);
    if (l < 1e-9) return false;
    o[0] = gx / l; o[1] = gy / l; o[2] = gz / l;
    return true;
  };
  const at = (x, y, z) => {
    let fx = (x - x0) / h, fy = (y - y0) / h, fz = (z - z0) / h;
    fx = clamp(fx, 0, nx - 1.001); fy = clamp(fy, 0, ny - 1.001); fz = clamp(fz, 0, nz - 1.001);
    const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz), u = fx - i, v = fy - j, w = fz - k;
    const q = (i * ny + j) * nz + k, sx = ny * nz;
    const a = D[q] * (1 - w) + D[q + 1] * w, b = D[q + nz] * (1 - w) + D[q + nz + 1] * w;
    const c = D[q + sx] * (1 - w) + D[q + sx + 1] * w, d = D[q + sx + nz] * (1 - w) + D[q + sx + nz + 1] * w;
    return (a * (1 - v) + b * v) * (1 - u) + (c * (1 - v) + d * v) * u;
  };
  /** the direction in which the distance grows (outwards), unit length; false where the field is flat */
  const grad = (x, y, z, o) => {
    const gx = at(x + h, y, z) - at(x - h, y, z), gy = at(x, y + h, z) - at(x, y - h, z), gz = at(x, y, z + h) - at(x, y, z - h);
    const l = Math.hypot(gx, gy, gz);
    if (l < 1e-9) return false;
    o[0] = gx / l; o[1] = gy / l; o[2] = gz / l;
    return true;
  };
  return { at, grad, way, inside: inside * h * h * h, size: [nx, ny, nz] };
}

// ---------------------------------------------------------------- tables
/** A table over (place along an axis, angle round it): values are splatted in, gaps filled from their neighbours. */
function table(t0, t1, nt, na, wrap = true) {
  const sum = new Float32Array(nt * na), cnt = new Float32Array(nt * na), dt = (t1 - t0) / nt;
  const T = {
    nt, na, v: sum, cnt,
    /** cell of (t, angle), or -1 outside */
    cell(t, ang) {
      const i = Math.floor((t - t0) / dt);
      if (i < 0 || i >= nt) return -1;
      let j = Math.floor(((ang + Math.PI) / (2 * Math.PI)) * na);
      if (j >= na) j = na - 1; if (j < 0) j = 0;
      return i * na + j;
    },
    add(t, ang, v) { const c = T.cell(t, ang); if (c >= 0) { sum[c] += v; cnt[c]++; } },
    max(t, ang, v) { const c = T.cell(t, ang); if (c >= 0) { if (!cnt[c] || v > sum[c]) sum[c] = v; cnt[c] = 1; } },
    mean() { for (let c = 0; c < sum.length; c++) if (cnt[c]) { sum[c] /= cnt[c]; cnt[c] = 1; } },
    /** empty cells take the mean of their filled neighbours, pass by pass */
    fill() {
      for (let pass = 0; pass < nt + na; pass++) {
        const add = [];
        for (let i = 0; i < nt; i++) for (let j = 0; j < na; j++) {
          const c = i * na + j;
          if (cnt[c]) continue;
          let s = 0, k = 0;
          for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) {
            if (a < 0 || a >= nt) continue;
            const bb = wrap ? (b + na) % na : b;
            if (bb < 0 || bb >= na) continue;
            if (cnt[a * na + bb]) { s += sum[a * na + bb]; k++; }
          }
          if (k) add.push(c, s / k);
        }
        if (!add.length) break;
        for (let q = 0; q < add.length; q += 2) { sum[add[q]] = add[q + 1]; cnt[add[q]] = 1; }
      }
    },
    blur(passes = 1) {
      const tmp = new Float32Array(sum.length);
      for (let p = 0; p < passes; p++) {
        for (let i = 0; i < nt; i++) for (let j = 0; j < na; j++) {
          let s = 0, k = 0;
          for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
            if (a < 0 || a >= nt) continue;
            const bb = wrap ? (b + na) % na : b;
            if (bb < 0 || bb >= na) continue;
            const w = (a === i ? 2 : 1) * (b === j ? 2 : 1);
            s += w * sum[a * na + bb]; k += w;
          }
          tmp[i * na + j] = s / k;
        }
        sum.set(tmp);
      }
    },
    /** value at (t, angle), bilinear, held beyond the ends */
    at(t, ang) {
      let fi = (t - t0) / dt - 0.5, fj = ((ang + Math.PI) / (2 * Math.PI)) * na - 0.5;
      fi = clamp(fi, 0, nt - 1);
      const i = Math.min(nt - 2, Math.floor(fi)), u = fi - i;
      let j = Math.floor(fj); const w = fj - j;
      let j1 = j + 1;
      if (wrap) { j = (j + na) % na; j1 = (j1 + na) % na; } else { j = clamp(j, 0, na - 1); j1 = clamp(j1, 0, na - 1); }
      return (sum[i * na + j] * (1 - w) + sum[i * na + j1] * w) * (1 - u) + (sum[(i + 1) * na + j] * (1 - w) + sum[(i + 1) * na + j1] * w) * u;
    },
  };
  return T;
}

// ---------------------------------------------------------------- the fit
/**
 * input:
 *   pos      Float32Array, the anatomy's vertices in the world (root at its male size and place)
 *   start    Uint32Array, first vertex of each mesh, and the total at the end
 *   struct   Uint16Array per mesh: which structure it belongs to (a muscle with its tendons, one side)
 *   spans    Uint8Array per structure: 1 if it runs from the trunk to the arm (SPANS_SHOULDER)
 *   hull     Uint8Array per mesh: 1 if it counts for the outer surface (muscles and bones, not sheaths)
 *   index    Uint32Array, the triangles of all meshes, numbering the vertices as `pos` does
 *   skin     { pos, nrm, idx, headStart, arm } vertices of body then head, normals, triangles, the body's aArm.x
 *   from, to landmarks of the anatomy figure and of the body (src/bodies.js); topFrom, topTo: their heights
 * Returns { pos: Float32Array (fitted), seg: per vertex weights (debug), log }.
 */
export function fitAnatomy(input, opt = {}) {
  const O = { margin: 0.003, settle: 4, relax: 20, depth: 0.003, step: 0.015, thick: 0.04, least: 0.001, even: 6, grid: 0.004, ...opt };
  const { pos, start, struct, spans, skin } = input;
  const n = pos.length / 3, meshes = start.length - 1, LA = input.from, LB = input.to;
  const A = skeleton(LA), B = skeleton(LB);
  const log = {};
  const t0 = performance.now();

  // -------- which structures are of the arm: by where they lie (their middle is on the arm, past the shoulder)
  const nStruct = spans.length, mid = new Float64Array(nStruct * 4);
  for (let m = 0; m < meshes; m++) {
    const s = struct[m] * 4;
    for (let i = start[m]; i < start[m + 1]; i++) { mid[s] += Math.abs(pos[i * 3]); mid[s + 1] += pos[i * 3 + 1]; mid[s + 2] += pos[i * 3 + 2]; mid[s + 3]++; }
  }
  const ofArm = new Uint8Array(nStruct);
  for (let s = 0; s < nStruct; s++) {
    if (spans[s] || !mid[s * 4 + 3]) continue;
    const x = mid[s * 4] / mid[s * 4 + 3], y = mid[s * 4 + 1] / mid[s * 4 + 3], z = mid[s * 4 + 2] / mid[s * 4 + 3];
    const u = along(A.upper, x, y, z), f = along(A.fore, x, y, z);
    ofArm[s] = (u.t > 0.05 && u.t <= 1 && u.d < 0.06) || (f.t > -0.1 && f.t <= 1 && f.d < 0.06) || (f.t > 1 && f.d < 0.12) ? 1 : 0;
  }
  log.armStructures = ofArm.reduce((a, b) => a + b, 0);

  // -------- how much of each segment carries a vertex of the anatomy figure
  // The arm hangs beside the trunk there, so "arm" cannot be told by distance alone: structures of the arm are
  // arm, those that span the shoulder change over along the upper arm (as the skin's own motion does), the rest
  // is trunk or leg by height.
  const W = new Float32Array(n * NSEG);
  const foreLenA = A.fore.len, crA = LA.crotch;
  for (let m = 0; m < meshes; m++) {
    const s = struct[m];
    for (let i = start[m]; i < start[m + 1]; i++) {
      const x = Math.abs(pos[i * 3]), y = pos[i * 3 + 1], z = pos[i * 3 + 2], w = i * NSEG;
      let arm = 0;
      if (ofArm[s]) arm = 1;
      else if (spans[s]) {
        // the deltoid lies on the arm and goes with it from the joint on (2); the others only where they have
        // reached the arm itself (their tendons), not where they pass beside it
        const u = along(A.upper, x, y, z);
        arm = spans[s] === 2 ? smooth(u.t, -0.12, 0.15) : smooth(u.t, 0.0, 0.3) * (1 - smooth(u.d, 0.035, 0.06));
      }
      if (arm > 0) {
        const f = along(A.fore, x, y, z);
        const lower = smooth(f.s, -0.035, 0.035), hand = smooth(f.s, foreLenA - 0.02, foreLenA + 0.02);
        W[w + SEG.upper] = arm * (1 - lower); W[w + SEG.fore] = arm * lower * (1 - hand); W[w + SEG.hand] = arm * lower * hand;
      }
      const leg = (1 - arm) * (1 - smooth(y, crA - 0.04, crA + 0.04));
      if (leg > 0) {
        const lower = smooth(y, LA.K[1] + 0.035, LA.K[1] - 0.035), foot = smooth(y, LA.A[1] + 0.03, LA.A[1] - 0.03);
        W[w + SEG.thigh] = leg * (1 - lower); W[w + SEG.shin] = leg * lower * (1 - foot); W[w + SEG.foot] = leg * lower * foot;
      }
      W[w] = 1 - arm - leg;
    }
  }

  // -------- skin samples: the vertices and the middle of every triangle
  const sv = skin.pos.length / 3, tris = skin.idx.length / 3, ns = sv + tris;
  const SP = new Float32Array(ns * 3), SN = new Float32Array(ns * 3), SA = new Float32Array(ns);
  SP.set(skin.pos); SN.set(skin.nrm);
  for (let i = 0; i < sv; i++) SA[i] = skin.arm ? skin.arm[i] || 0 : 0;
  for (let t = 0; t < tris; t++) {
    const a = skin.idx[t * 3], b = skin.idx[t * 3 + 1], c = skin.idx[t * 3 + 2], j = (sv + t) * 3;
    for (let k = 0; k < 3; k++) {
      SP[j + k] = (skin.pos[a * 3 + k] + skin.pos[b * 3 + k] + skin.pos[c * 3 + k]) / 3;
      SN[j + k] = skin.nrm[a * 3 + k] + skin.nrm[b * 3 + k] + skin.nrm[c * 3 + k];
    }
    const l = Math.hypot(SN[j], SN[j + 1], SN[j + 2]) || 1;
    SN[j] /= l; SN[j + 1] /= l; SN[j + 2] /= l;
    SA[sv + t] = (SA[a] + SA[b] + SA[c]) / 3;
  }

  // -------- 1. pose
  // the column: heights by the trunk's landmarks, widths by the shoulders and hips, so that the joints of
  // the limbs land where the limbs are put
  const topA = input.topFrom, topB = input.topTo;
  const yMap = curve([0, ...LA.trunk, topA], [0, ...LB.trunk, topB]);
  const wide = lines([LA.H[1], LA.S[1], LA.trunk[4]], [LB.H[0] / LA.H[0], LB.S[0] / LA.S[0], 1]);
  const midZ = (P, count, keep, y0, y1) => { // per height the middle of the figure front to back
    const nb = Math.ceil((y1 - y0) / 0.01), lo = new Float32Array(nb).fill(9), hi = new Float32Array(nb).fill(-9);
    for (let i = 0; i < count; i++) {
      if (!keep(i)) continue;
      const b = Math.floor((P[i * 3 + 1] - y0) / 0.01);
      if (b < 0 || b >= nb) continue;
      const z = P[i * 3 + 2];
      if (z < lo[b]) lo[b] = z; if (z > hi[b]) hi[b] = z;
    }
    const v = new Float32Array(nb);
    let last = 0;
    for (let b = 0; b < nb; b++) { if (hi[b] > -9) last = (lo[b] + hi[b]) / 2; v[b] = last; }
    for (let b = nb - 2; b >= 0; b--) if (hi[b] === -9) v[b] = v[b + 1];
    for (let p = 0; p < 6; p++) { let prev = v[0]; for (let b = 1; b < nb - 1; b++) { const c = v[b]; v[b] = (prev + 2 * c + v[b + 1]) / 4; prev = c; } }
    return (y) => { const f = clamp((y - y0) / 0.01 - 0.5, 0, nb - 1), b = Math.min(nb - 2, Math.floor(f)); return v[b] + (v[b + 1] - v[b]) * (f - b); };
  };
  const hull = input.hull;
  const hullOf = new Uint8Array(n);
  for (let m = 0; m < meshes; m++) if (!hull || hull[m]) hullOf.fill(1, start[m], start[m + 1]);
  const zA = midZ(pos, n, (i) => hullOf[i] && W[i * NSEG] > 0.5, LA.crotch - 0.06, topA + 0.02);
  const zB = midZ(SP, ns, (i) => SA[i] < ARM_FROM && Math.abs(SP[i * 3]) < LB.S[0] + 0.08, LB.crotch - 0.06, topB + 0.02);

  const P1 = new Float32Array(n * 3), o = [0, 0, 0];
  const column = (x, y, z, o) => { const k = wide(y), y2 = yMap(y); o[0] = x * k; o[1] = y2; o[2] = zB(y2) + (z - zA(y)) * k; };
  // hand and foot: boxes round what lies past the wrist and under the ankle in each figure, one carried to the other
  const boxMap = boxes(input, A, B, W, hullOf, SP, ns, log);
  const carry = boxMap.map((bm) => [null, carrier(A.upper, B.upper), carrier(A.fore, B.fore, bm.twist, 0.12, 0.97), null, carrier(A.thigh, B.thigh), carrier(A.shin, B.shin), null]);
  const pose = (x, y, z, w, out, right) => {
    let px = 0, py = 0, pz = 0;
    for (let g = 0; g < NSEG; g++) {
      const k = W[w + g];
      if (!k) continue;
      if (g === 0) column(x, y, z, o);
      else if (g === SEG.hand) boxMap[right].hand(x, y, z, o);
      else if (g === SEG.foot) boxMap[right].foot(x, y, z, o);
      else carry[right][g](x, y, z, o);
      px += k * o[0]; py += k * o[1]; pz += k * o[2];
    }
    out[0] = px; out[1] = py; out[2] = pz;
  };
  const q = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const sgn = pos[i * 3] < 0 ? -1 : 1;
    pose(pos[i * 3] * sgn, pos[i * 3 + 1], pos[i * 3 + 2], i * NSEG, q, sgn < 0 ? 0 : 1);
    P1[i * 3] = q[0] * sgn; P1[i * 3 + 1] = q[1]; P1[i * 3 + 2] = q[2];
  }
  log.pose = performance.now() - t0;
  if (O.stage === 1) return { pos: P1, W, log };

  // -------- 2. girth
  // per segment: where a point lies along its axis and round it
  const limb = (Bn) => (x, y, z, r) => {
    x -= Bn.a[0]; y -= Bn.a[1]; z -= Bn.a[2];
    const s = x * Bn.ax[0] + y * Bn.ax[1] + z * Bn.ax[2];
    const rx = x - Bn.ax[0] * s, ry = y - Bn.ax[1] * s, rz = z - Bn.ax[2] * s;
    r.t = s / Bn.len; r.x = rx; r.y = ry; r.z = rz; r.r = Math.hypot(rx, ry, rz);
    r.ang = Math.atan2(rx * Bn.out[0] + ry * Bn.out[1] + rz * Bn.out[2], rx * Bn.front[0] + ry * Bn.front[1] + rz * Bn.front[2]);
  };
  const where = [
    (x, y, z, r) => { const zc = zB(y); r.t = y; r.x = x; r.y = 0; r.z = z - zc; r.r = Math.hypot(x, z - zc); r.ang = Math.atan2(z - zc, x); },
    limb(B.upper), limb(B.fore), null, limb(B.thigh), limb(B.shin), null,
  ];
  // t is height for the column, a share of the bone's length for the limbs
  const span = [[LB.crotch - 0.06, topB + 0.02], [-0.45, 1.3], [-0.3, 1.25], null, [-0.4, 1.25], [-0.25, 1.2], null];
  const reach = [9, LB.rArm[0] * 2.0, LB.rArm[1] * 2.0, 0, 0.21, 0.14, 0];
  const lenOf = [1, B.upper.len, B.fore.len, 0, B.thigh.len, B.shin.len, 0];
  const skinR = [], bodyR = [], ratio = [];
  const r = {};
  for (let g = 0; g < NSEG; g++) {
    if (!where[g]) continue;
    const cellLen = g === 0 ? 0.01 : 0.01 / lenOf[g];
    const nt = Math.round((span[g][1] - span[g][0]) / cellLen), na = g === 0 ? 72 : 48;
    const S = (skinR[g] = table(span[g][0], span[g][1], nt, na)), Bd = (bodyR[g] = table(span[g][0], span[g][1], nt, na));
    for (let i = 0; i < ns; i++) {
      const x = SP[i * 3], y = SP[i * 3 + 1], z = SP[i * 3 + 2];
      if (g === 0) { if (SA[i] >= ARM_FROM) continue; where[0](x, y, z, r); if (r.r > 0.005) S.add(r.t, r.ang, r.r); continue; }
      const sgn = x < 0 ? -1 : 1;
      where[g](x * sgn, y, z, r);
      if (r.r > reach[g] || r.r < 0.004) continue;
      // only skin that faces away from the axis: not the ribs beside the arm, nor the other leg
      if ((SN[i * 3] * sgn * r.x + SN[i * 3 + 1] * r.y + SN[i * 3 + 2] * r.z) / r.r < 0.2) continue;
      if (g === SEG.upper || g === SEG.fore) { if (SA[i] < 0.02 && i < sv && skin.arm && i < (skin.headStart ?? sv)) continue; }
      S.add(r.t, r.ang, r.r);
    }
    S.mean();
    for (let i = 0; i < n; i++) {
      if (!hullOf[i] || W[i * NSEG + g] < 0.5) continue;
      const x = P1[i * 3], sgn = x < 0 ? -1 : 1;
      where[g](g === 0 ? x : x * sgn, P1[i * 3 + 1], P1[i * 3 + 2], r);
      Bd.max(r.t, r.ang, r.r);
    }
    log[`seg${g}`] = { skinCells: S.cnt.reduce((a, b) => a + b, 0), bodyCells: Bd.cnt.reduce((a, b) => a + b, 0), cells: nt * na };
    const K = (ratio[g] = table(span[g][0], span[g][1], nt, na));
    for (let c = 0; c < nt * na; c++) if (S.cnt[c] && Bd.cnt[c]) { K.v[c] = clamp((S.v[c] - O.margin) / Math.max(Bd.v[c], 0.004), 0.5, 2.6); K.cnt[c] = 1; }
    K.fill(); K.blur(O.blur ?? 3);
  }
  const P2 = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const x = P1[i * 3], y = P1[i * 3 + 1], z = P1[i * 3 + 2], sgn = x < 0 ? -1 : 1, w = i * NSEG;
    let px = 0, py = 0, pz = 0;
    for (let g = 0; g < NSEG; g++) {
      const k = W[w + g];
      if (!k) continue;
      if (!where[g]) { px += k * x; py += k * y; pz += k * z; continue; }
      const mx = g === 0 ? x : x * sgn;
      where[g](mx, y, z, r);
      const s = ratio[g].at(r.t, r.ang) - 1;
      px += k * (mx + r.x * s) * (g === 0 ? 1 : sgn); py += k * (y + r.y * s); pz += k * (z + r.z * s);
    }
    P2[i * 3] = px; P2[i * 3 + 1] = py; P2[i * 3 + 2] = pz;
  }
  log.girth = performance.now() - t0;
  if (O.stage === 2) return { pos: P2, W, log, tables: { skinR, bodyR, ratio } };

  // -------- 3. settle against the skin itself
  settle(P2, hullOf, input, O, log, P1);
  log.total = performance.now() - t0;
  return { pos: P2, W, log };
}

/**
 * Boxes round the hand and round the foot of each figure, and the maps that carry one to the other.
 * A box has its first axis along the hand (the foot) and its third through the palm (up through the foot), and
 * is as large as the part is. Also how far the forearm has to be turned round its axis for the palms to agree:
 * the anatomy figure holds its palms forward, a body lets them face the thighs.
 */
function boxes(input, A, B, W, hullOf, SP, ns, log) {
  const { pos } = input, n = pos.length / 3;
  const fit = (pts, lead, face, flat, wrist) => {
    const m = pts.length / 3, c = [0, 0, 0];
    for (let i = 0; i < m; i++) { c[0] += pts[i * 3]; c[1] += pts[i * 3 + 1]; c[2] += pts[i * 3 + 2]; }
    c[0] /= m; c[1] /= m; c[2] /= m;
    const C = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < m; i++) {
      const x = pts[i * 3] - c[0], y = pts[i * 3 + 1] - c[1], z = pts[i * 3 + 2] - c[2];
      C[0] += x * x; C[1] += x * y; C[2] += x * z; C[3] += y * y; C[4] += y * z; C[5] += z * z;
    }
    const mul = (v) => [C[0] * v[0] + C[1] * v[1] + C[2] * v[2], C[1] * v[0] + C[3] * v[1] + C[4] * v[2], C[2] * v[0] + C[4] * v[1] + C[5] * v[2]];
    let a, b, d;
    if (flat) { // foot: the longest axis, turned to `lead`; the second lies level
      a = norm(lead);
      for (let it = 0; it < 80; it++) a = norm(mul(a));
      if (dot(a, lead) < 0) a = a.map((v) => -v);
      b = norm(cross(face, a)); d = cross(a, b);
    } else {
      // hand: the third axis goes through the palm (the direction in which the hand is thinnest); the first
      // runs from the wrist to the fingertips. A hand with its thumb is about as wide as long, so its longest
      // axis says little.
      const tr = C[0] + C[3] + C[5];
      d = norm(face);
      for (let it = 0; it < 200; it++) { const v = mul(d); d = norm([tr * d[0] - v[0], tr * d[1] - v[1], tr * d[2] - v[2]]); }
      if (dot(d, face) < 0) d = d.map((v) => -v);
      let far = 0;
      for (let i = 0; i < m; i++) far = Math.max(far, (pts[i * 3] - wrist[0]) * lead[0] + (pts[i * 3 + 1] - wrist[1]) * lead[1] + (pts[i * 3 + 2] - wrist[2]) * lead[2]);
      const tip = [0, 0, 0]; let k = 0;
      for (let i = 0; i < m; i++) {
        const x = pts[i * 3] - wrist[0], y = pts[i * 3 + 1] - wrist[1], z = pts[i * 3 + 2] - wrist[2];
        if (x * lead[0] + y * lead[1] + z * lead[2] > 0.75 * far) { tip[0] += x; tip[1] += y; tip[2] += z; k++; }
      }
      const q = dot(tip, d);
      a = norm(sub(tip, d.map((v) => v * q))); b = cross(d, a);
    }
    const ax = [a, b, d], lo = [9, 9, 9], hi = [-9, -9, -9];
    for (let i = 0; i < m; i++) for (let k = 0; k < 3; k++) {
      const v = (pts[i * 3] - c[0]) * ax[k][0] + (pts[i * 3 + 1] - c[1]) * ax[k][1] + (pts[i * 3 + 2] - c[2]) * ax[k][2];
      if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v;
    }
    return { c, ax, lo, hi };
  };
  const carry = (from, to) => (x, y, z, o) => {
    x -= from.c[0]; y -= from.c[1]; z -= from.c[2];
    o[0] = to.c[0]; o[1] = to.c[1]; o[2] = to.c[2];
    for (let k = 0; k < 3; k++) {
      const v = x * from.ax[k][0] + y * from.ax[k][1] + z * from.ax[k][2];
      const u = to.lo[k] + ((v - from.lo[k]) / (from.hi[k] - from.lo[k])) * (to.hi[k] - to.lo[k]);
      o[0] += to.ax[k][0] * u; o[1] += to.ax[k][1] * u; o[2] += to.ax[k][2] * u;
    }
  };
  const LB = B.L, flatten = (v) => { const k = dot(v, B.fore.ax); return norm(sub(v, B.fore.ax.map((q) => q * k))); };
  // each side by itself (the hands of a body need not be posed alike), mirrored to x > 0
  const side = (sgn) => {
    const gather = (count, P, keep) => { const out = []; for (let i = 0; i < count; i++) if (P[i * 3] * sgn > 0 && keep(i)) out.push(Math.abs(P[i * 3]), P[i * 3 + 1], P[i * 3 + 2]); return out; };
    // hand: past the wrist. Palm forward in the anatomy figure; in a body anywhere from there to facing backwards.
    const handA = gather(n, pos, (i) => hullOf[i] && W[i * NSEG + SEG.hand] > 0.5);
    const handB = gather(ns, SP, (i) => { const f = along(B.fore, Math.abs(SP[i * 3]), SP[i * 3 + 1], SP[i * 3 + 2]); return f.t > 1 && f.d < 0.16; });
    const hA = fit(handA, A.fore.ax, [0, 0, 1], false, A.fore.b), hB = fit(handB, B.fore.ax, norm([-1, 0, 0.6]), false, B.fore.b);
    // the turn of the forearm: from the anatomy's palm, carried by the forearm, to the body's, round the body's forearm
    const turn = [0, 0, 0];
    carrier(A.fore, B.fore)(A.fore.a[0] + hA.ax[2][0], A.fore.a[1] + hA.ax[2][1], A.fore.a[2] + hA.ax[2][2], turn);
    const p0 = flatten(sub(turn, B.fore.a)), p1 = flatten(hB.ax[2]);
    const twist = Math.atan2(dot(cross(p0, p1), B.fore.ax), dot(p0, p1));
    // foot: under the ankle
    const footA = gather(n, pos, (i) => hullOf[i] && W[i * NSEG + SEG.foot] > 0.5);
    const footB = gather(ns, SP, (i) => SP[i * 3 + 1] < LB.A[1] && Math.abs(Math.abs(SP[i * 3]) - LB.A[0]) < 0.14);
    const fA = fit(footA, [0, 0, 1], [0, 1, 0], true), fB = fit(footB, [0, 0, 1], [0, 1, 0], true);
    log[sgn > 0 ? 'right' : 'left'] = { twistDeg: (twist * 180) / Math.PI, hand: { from: hA, to: hB, nFrom: handA.length / 3, nTo: handB.length / 3 }, foot: { from: fA, to: fB, nFrom: footA.length / 3, nTo: footB.length / 3 } };
    return { hand: carry(hA, hB), foot: carry(fA, fB), twist };
  };
  return [side(-1), side(1)]; // [left, right]
}

/**
 * Evens the fitted figure out against the skin: where the outer surface lies deeper or shallower than wanted
 * the layers under that patch of skin are moved along its normal, most at the surface and less with depth;
 * then whatever is still outside is put inside.
 */
function settle(P, hullOf, input, O, log, P1) {
  const skin = input.skin;
  const n = P.length / 3, F = skinField(skin);
  const sv = skin.pos.length / 3, idx = skin.idx, nrm = skin.nrm;
  // neighbours on the skin, for evening a field out over it
  const deg = new Float32Array(sv);
  for (let t = 0; t < idx.length; t++) deg[idx[t]] += 2;
  const even = (v, has, passes) => {
    const acc = new Float32Array(sv), cnt = new Float32Array(sv);
    for (let p = 0; p < passes; p++) {
      acc.fill(0); cnt.fill(0);
      for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) {
        const a = idx[t + e], b = idx[t + ((e + 1) % 3)];
        if (has[b]) { acc[a] += v[b]; cnt[a]++; }
        if (has[a]) { acc[b] += v[a]; cnt[b]++; }
      }
      for (let j = 0; j < sv; j++) if (cnt[j]) { v[j] = has[j] ? 0.4 * v[j] + (0.6 * acc[j]) / cnt[j] : acc[j] / cnt[j]; has[j] = 1; }
    }
  };
  const S = skinSdf(skin, O.grid);
  log.insideM3 = S.inside;
  const at = new Int32Array(n), dist = new Float32Array(n), g = [0, 0, 0];
  const gap = new Float32Array(sv), has = new Uint8Array(sv);
  log.settle = [];
  const deep = O.thick + 0.012, reach = deep + 0.02;
  for (let round = 0; round < O.settle; round++) {
    gap.fill(9); has.fill(0);
    for (let i = 0; i < n; i++) {
      if (at[i] < 0) continue; // deep inside: it is not moved, so it stays deep
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], d = S.at(x, y, z);
      dist[i] = d;
      if (d < -deep) { at[i] = -1; continue; }
      F.signed(x, y, z, reach);
      const j = (at[i] = F.signed.i < 0 ? -2 : F.signed.i); // -2: no skin vertex in reach (far out in a gap); it is still brought in below
      if (j >= 0 && hullOf[i] && -d < gap[j]) { gap[j] = -d; has[j] = 1; }
    }
    // how far the surface under each skin vertex has to come out (+) or go in (-)
    let sum = 0, cnt = 0;
    for (let j = 0; j < sv; j++) if (has[j]) { gap[j] = clamp(gap[j] - O.depth, -O.step, O.step); sum += Math.abs(gap[j]); cnt++; } else gap[j] = 0;
    even(gap, has, O.even);
    for (let i = 0; i < n; i++) {
      if (at[i] < 0) continue;
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      if (!F.patch(x, y, z, reach, gap)) continue;
      // the layers under the surface follow, less with depth; the way is the one the distance grows in
      const k = F.patch.e * clamp(1 + (dist[i] + 0.004) / O.thick, 0, 1), N = S.way(x, y, z, g) ? g : F.patch.n;
      P[i * 3] = x + N[0] * k; P[i * 3 + 1] = y + N[1] * k; P[i * 3 + 2] = z + N[2] * k;
    }
    log.settle.push({ meanMm: (sum / cnt) * 1000, cells: cnt });
  }
  // safety: nothing stays outside, or nearer the skin than `least`. By the field first (which knows the folds
  // and gaps), then by the distance the check uses (the nearest skin vertex and its normal), in turn until
  // both are content.
  const seen = new Float32Array(n).fill(1); // the distance by the check at the last look
  const hits = new Uint8Array(n); // how often a vertex had to be moved: the few that the two measures pass back and forth go a little deeper each time
  /** one vertex walks in by the field, a few millimetres at a time, the way its whole neighbourhood goes; true if it moved */
  const walkIn = (i) => {
    let x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], d = S.at(x, y, z);
    dist[i] = d;
    if (d <= -O.least) return 0;
    const least = O.least * (1 + 0.5 * Math.min(4, hits[i]));
    let went = 0;
    for (let it = 0; it < 60 && d > -least; it++) {
      if (!S.way(x, y, z, g)) break;
      const k = Math.min(d + least + 0.0003, 0.003);
      x -= g[0] * k; y -= g[1] * k; z -= g[2] * k; went += k;
      d = S.at(x, y, z);
    }
    if (d > -least) { // no way in was found (the field is level there): to the nearest skin itself
      F.signed(x, y, z, 0.12); const j = F.signed.i;
      if (j >= 0) { const k = least + 0.0003; x = skin.pos[j * 3] - nrm[j * 3] * k; y = skin.pos[j * 3 + 1] - nrm[j * 3 + 1] * k; z = skin.pos[j * 3 + 2] - nrm[j * 3 + 2] * k; }
    }
    P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; dist[i] = S.at(x, y, z);
    return went || 1e-6;
  };
  const vertices = (label) => {
    for (let turn = 0; turn < 14; turn++) {
      let moved = 0, far = 0;
      for (let i = 0; i < n; i++) {
        if (at[i] === -1) continue;
        const w = walkIn(i);
        if (w) { moved++; hits[i]++; if (w > far) far = w; }
      }
      // by the distance the check uses (the nearest skin vertex and its normal)
      let movedE = 0, farE = 0;
      for (let i = 0; i < n; i++) {
        if (at[i] === -1 || seen[i] < -0.012) continue;
        const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
        const d = (seen[i] = F.signed(x, y, z, 0.04)), j = F.signed.i;
        if (j < 0 || d <= -O.least) continue;
        const push = d + O.least * (1 + 0.5 * Math.min(8, hits[i]++)) + 0.0003;
        if (S.at(x, y, z) < -0.0003 && S.way(x, y, z, g)) {
          // the field has it inside: the skin vertex that reads it as outside is the far wall of a fold (under
          // the breast, between the buttocks), and going in by that wall's normal would lead out into the fold.
          // Deeper the way the field leads, until this wall's vertices are the nearer ones.
          P[i * 3] = x - g[0] * push; P[i * 3 + 1] = y - g[1] * push; P[i * 3 + 2] = z - g[2] * push;
        } else if (hits[i] > 4) { // it keeps changing its mind about which skin vertex is nearest: put it right under this one
          P[i * 3] = skin.pos[j * 3] - nrm[j * 3] * 0.0015; P[i * 3 + 1] = skin.pos[j * 3 + 1] - nrm[j * 3 + 1] * 0.0015; P[i * 3 + 2] = skin.pos[j * 3 + 2] - nrm[j * 3 + 2] * 0.0015;
        } else { P[i * 3] = x - nrm[j * 3] * push; P[i * 3 + 1] = y - nrm[j * 3 + 1] * push; P[i * 3 + 2] = z - nrm[j * 3 + 2] * push; }
        seen[i] = 1; // look again next turn
        movedE++; if (push > farE) farE = push;
      }
      log.safety.push({ label, moved, farMm: far * 1000, movedByCheck: movedE, farByCheckMm: farE * 1000 });
      if (!moved && !movedE) break;
    }
  };
  const safe = (tag) => {
  vertices(`vertices${tag}`);
  // Triangles: with all its corners inside, a triangle can still cut through the air - across a groove of the
  // skin, or from the arm to the ribs under the armpit. Where the middle of a triangle or of one of its edges
  // is outside, its corners are drawn the way the field leads in from that point (towards the closed end of a
  // gap), and then kept inside as vertices; again and again, a few millimetres at a time.
  const tri = input.index;
  if (tri) {
    const acc = new Float32Array(n * 3), cnt = new Uint16Array(n), hot = new Uint8Array(tri.length / 3).fill(1);
    for (let turn = 0; turn < (O.triTurns ?? 40); turn++) {
      let bad = 0;
      const pull = (x, y, z, a, b, c) => {
        const d = S.at(x, y, z);
        if (d <= -0.0003 || !S.way(x, y, z, g)) return 0;
        const k = Math.min(d + 0.0012, 0.003);
        acc[a * 3] -= g[0] * k; acc[a * 3 + 1] -= g[1] * k; acc[a * 3 + 2] -= g[2] * k; cnt[a]++;
        acc[b * 3] -= g[0] * k; acc[b * 3 + 1] -= g[1] * k; acc[b * 3 + 2] -= g[2] * k; cnt[b]++;
        if (c >= 0) { acc[c * 3] -= g[0] * k; acc[c * 3 + 1] -= g[1] * k; acc[c * 3 + 2] -= g[2] * k; cnt[c]++; }
        return 1;
      };
      for (let t = 0; t < tri.length; t += 3) {
        if (!hot[t / 3]) continue;
        const a = tri[t], b = tri[t + 1], c = tri[t + 2];
        // only triangles near the skin can be outside
        if (turn === 0 && (at[a] === -1 || dist[a] < -0.03) && (at[b] === -1 || dist[b] < -0.03) && (at[c] === -1 || dist[c] < -0.03)) { hot[t / 3] = 0; continue; }
        const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2], bx = P[b * 3], by = P[b * 3 + 1], bz = P[b * 3 + 2], cx = P[c * 3], cy = P[c * 3 + 1], cz = P[c * 3 + 2];
        const k = pull((ax + bx + cx) / 3, (ay + by + cy) / 3, (az + bz + cz) / 3, a, b, c)
          + pull((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, a, b, -1) + pull((bx + cx) / 2, (by + cy) / 2, (bz + cz) / 2, b, c, -1) + pull((cx + ax) / 2, (cy + ay) / 2, (cz + az) / 2, c, a, -1);
        // a long one is looked at all over (the sheet of the latissimus crosses the armpit in triangles 8 cm long)
        const long = Math.max((ax - bx) ** 2 + (ay - by) ** 2 + (az - bz) ** 2, (bx - cx) ** 2 + (by - cy) ** 2 + (bz - cz) ** 2, (cx - ax) ** 2 + (cy - ay) ** 2 + (cz - az) ** 2);
        let more = 0;
        if (long > 0.012 * 0.012) {
          const m = Math.min(12, Math.ceil(Math.sqrt(long) / 0.006));
          for (let p = 1; p < m; p++) for (let q = 1; p + q < m; q++) {
            const u = p / m, v = q / m, w = 1 - u - v;
            more += pull(ax * u + bx * v + cx * w, ay * u + by * v + cy * w, az * u + bz * v + cz * w, a, b, c);
          }
          for (let p = 1; p < m; p++) { // and along its edges
            const u = p / m, w = 1 - u;
            more += pull(ax * u + bx * w, ay * u + by * w, az * u + bz * w, a, b, -1) + pull(bx * u + cx * w, by * u + cy * w, bz * u + cz * w, b, c, -1) + pull(cx * u + ax * w, cy * u + ay * w, cz * u + az * w, c, a, -1);
          }
        }
        if (k || more) bad++;
      }
      let moved = 0;
      for (let i = 0; i < n; i++) {
        if (!cnt[i]) continue;
        P[i * 3] += acc[i * 3] / cnt[i]; P[i * 3 + 1] += acc[i * 3 + 1] / cnt[i]; P[i * 3 + 2] += acc[i * 3 + 2] / cnt[i];
        acc[i * 3] = acc[i * 3 + 1] = acc[i * 3 + 2] = 0; cnt[i] = 0; seen[i] = 1; if (at[i] === -1) at[i] = 0;
        walkIn(i); moved++;
      }
      log.triangles.push({ tag, bad, moved });
      if (!bad) break;
    }
    vertices(`after triangles${tag}`);
  }
  };
  log.safety = []; log.triangles = [];
  safe('');
  if (P1 && O.relax) {
    relax(P, P1, input, S, O, log, g);
    for (let i = 0; i < n; i++) { seen[i] = 1; if (at[i] === -1) at[i] = 0; dist[i] = S.at(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); }
    safe(' (relaxed)');
  }
}

/**
 * The vertices of the anatomy figure that lie at one place (a piece's vertices doubled along its seams, and the
 * seam of a muscle with its tendon) as one, and their neighbours along the triangles: { of, count, nb, first }.
 */
function welded(input) {
  const pos = input.pos, n = pos.length / 3, of = new Int32Array(n), ids = new Map();
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos[i * 3] * 1e5)},${Math.round(pos[i * 3 + 1] * 1e5)},${Math.round(pos[i * 3 + 2] * 1e5)}`;
    let w = ids.get(k);
    if (w === undefined) ids.set(k, (w = ids.size));
    of[i] = w;
  }
  const count = ids.size, I = input.index, deg = new Uint32Array(count + 1);
  for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) deg[of[I[t + e]]] += 2;
  const first = new Uint32Array(count + 1);
  for (let w = 0; w < count; w++) first[w + 1] = first[w] + deg[w];
  const nb = new Int32Array(first[count]), fill = first.slice(0, count);
  for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = of[I[t + e]], b = of[I[t + ((e + 1) % 3)]];
    if (a === b) continue;
    nb[fill[a]++] = b; nb[fill[b]++] = a;
  }
  return { of, count, nb, first, end: fill };
}

/**
 * The way each vertex has gone since the pose (P - P1), evened out over the surface, while the surface is kept
 * inside the skin: O.relax rounds of a few passes of evening, each followed by taking in what came out (by the
 * distance field, the way it leads in). Since the next round evens those moves out again, what had to go in
 * takes its neighbours along instead of standing in as a dent of single vertices.
 */
function relax(P, P1, input, S, O, log, g) {
  const W = (input.weld ||= welded(input)), n = P.length / 3, c = W.count;
  const D = new Float64Array(c * 3), X = new Float64Array(c * 3), k = new Float64Array(c);
  for (let i = 0; i < n; i++) {
    const w = W.of[i] * 3;
    for (let a = 0; a < 3; a++) { D[w + a] += P[i * 3 + a] - P1[i * 3 + a]; X[w + a] += P1[i * 3 + a]; }
    k[W.of[i]]++;
  }
  for (let w = 0; w < c; w++) for (let a = 0; a < 3; a++) { D[w * 3 + a] /= k[w]; X[w * 3 + a] /= k[w]; }
  const E = new Float64Array(c * 3), lam = O.relaxStep ?? 0.6, want = O.least * 2;
  const even = () => {
    for (let w = 0; w < c; w++) {
      const a = W.first[w], b = W.end[w];
      if (a === b) { E[w * 3] = D[w * 3]; E[w * 3 + 1] = D[w * 3 + 1]; E[w * 3 + 2] = D[w * 3 + 2]; continue; }
      let x = 0, y = 0, z = 0;
      for (let q = a; q < b; q++) { const v = W.nb[q] * 3; x += D[v]; y += D[v + 1]; z += D[v + 2]; }
      const m = b - a;
      E[w * 3] = D[w * 3] + lam * (x / m - D[w * 3]); E[w * 3 + 1] = D[w * 3 + 1] + lam * (y / m - D[w * 3 + 1]); E[w * 3 + 2] = D[w * 3 + 2] + lam * (z / m - D[w * 3 + 2]);
    }
    D.set(E);
  };
  const rounds = [];
  for (let r = 0; r < O.relax; r++) {
    for (let p = 0; p < (O.relaxPasses ?? 3); p++) even();
    let out = 0;
    for (let w = 0; w < c; w++) {
      let x = X[w * 3] + D[w * 3], y = X[w * 3 + 1] + D[w * 3 + 1], z = X[w * 3 + 2] + D[w * 3 + 2], d = S.at(x, y, z);
      if (d <= -want) continue;
      out++;
      for (let it = 0; it < 8 && d > -want; it++) {
        if (!S.way(x, y, z, g)) break;
        const s = Math.min(d + want + 0.0002, 0.003);
        x -= g[0] * s; y -= g[1] * s; z -= g[2] * s; d = S.at(x, y, z);
      }
      D[w * 3] = x - X[w * 3]; D[w * 3 + 1] = y - X[w * 3 + 1]; D[w * 3 + 2] = z - X[w * 3 + 2];
    }
    rounds.push(out);
  }
  let moved = 0;
  for (let i = 0; i < n; i++) {
    const w = W.of[i], x = P1[i * 3] + D[w * 3], y = P1[i * 3 + 1] + D[w * 3 + 1], z = P1[i * 3 + 2] + D[w * 3 + 2];
    moved = Math.max(moved, Math.hypot(x - P[i * 3], y - P[i * 3 + 1], z - P[i * 3 + 2]));
    P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z;
  }
  log.relax = { rounds: O.relax, welded: c, farthestMm: +(moved * 1000).toFixed(2), outsideByRound: rounds.filter((_, i) => i % 5 === 0 || i === rounds.length - 1) };
}

/**
 * The check: for every vertex the signed distance to the skin (negative inside).
 * Returns { d: Float32Array, i: Int32Array (the skin vertex read) }.
 */
export function measure(P, skin, reach = 0.09) {
  const n = P.length / 3, F = skinField(skin), d = new Float32Array(n), at = new Int32Array(n);
  for (let i = 0; i < n; i++) { d[i] = F.signed(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], reach); at[i] = F.signed.i; }
  return { d, i: at };
}

/** src/body.js `bodyIdle` in JavaScript, for checking the motion: moves p (array of 3) in place. */
export function bodyIdle(p, armX, armY, time, L, idle = 1) {
  const side = p[0] < 0 ? -1 : 1;
  const S = [L.S[0] * side, L.S[1], L.S[2]], E = [L.E[0] * side, L.E[1], L.E[2]];
  const chest = [L.trunk[2] - 0.02, L.trunk[3], -0.03, L.S[0] * 0.85], neck = [L.trunk[4] - 0.01, L.chin + 0.03, -0.02, 0.07];
  const rotX = (c, a) => { const s = Math.sin(a), k = Math.cos(a), y = p[1] - c[1], z = p[2] - c[2]; p[1] = c[1] + k * y - s * z; p[2] = c[2] + s * y + k * z; };
  const rotZ = (c, a) => { const s = Math.sin(a), k = Math.cos(a), x = p[0] - c[0], y = p[1] - c[1]; p[0] = c[0] + k * x - s * y; p[1] = c[1] + s * x + k * y; };
  const ss = (a, b, x) => smooth(x, a, b);
  const ph = time * 0.85 + side * 0.9;
  rotX(E, -(0.15 + 0.15 * Math.sin(ph + 1.1)) * armY * idle);
  rotX(S, 0.085 * Math.sin(ph) * armX * idle);
  rotZ(S, side * 0.045 * (0.5 + 0.5 * Math.sin(time * 0.6 + side)) * armX * idle);
  const trunk = (1 - armX) * idle, e = 0.5 + 0.5 * Math.sin(time * 1.5);
  const wy = ss(chest[0] - 0.14, chest[0] + 0.05, p[1]) * (1 - ss(chest[1], chest[1] + 0.09, p[1]));
  const wx = 1 - ss(chest[3] * 0.85, chest[3] * 1.25, Math.abs(p[0]));
  const w = wy * wx * trunk;
  p[2] = chest[2] + (p[2] - chest[2]) * (1 + 0.045 * e * w);
  p[0] *= 1 + 0.012 * e * w;
  p[1] += 0.005 * e * ss(chest[0] - 0.05, chest[1], p[1]) * idle;
  const inNeck = 1 - ss(neck[1] - 0.05, neck[1] + 0.01, p[1]);
  const hw = ss(neck[0], neck[1], p[1]) * (1 - inNeck * ss(neck[3], neck[3] * 1.6, Math.abs(p[0]))) * trunk;
  const yaw = (0.2 * Math.sin(time * 0.37) + 0.07 * Math.sin(time * 0.83 + 1.3)) * hw;
  const pitch = 0.06 * Math.sin(time * 0.51 + 0.7) * hw;
  const qx = p[0], qz = p[2] - neck[2], c = Math.cos(yaw), s = Math.sin(yaw);
  p[0] = c * qx + s * qz; p[2] = -s * qx + c * qz + neck[2];
  rotX([0, neck[0], neck[2]], pitch);
  p[0] += 0.004 * Math.sin(time * 0.6) * p[1] * idle;
  return p;
}

/**
 * How much of the arm's idle motion each fitted vertex takes. The skin has it by the rule of src/body.js
 * (loadBody: aArm, in skin.armXY); gate 'near' (the one used) reads it from the skin round the vertex. The
 * others apply the rule to the vertex's own place along the arm, for the vertices under arm skin (gate 'skin')
 * or for the meshes given (gate: Uint8Array per mesh); they leave steps where the skin has none.
 * Returns Uint8Array, two per vertex (0..255).
 */
export function armWeights(P, input, L, gate = 'near') {
  const n = P.length / 3, out = new Uint8Array(n * 2), B = skeleton(L), skin = input.skin;
  if (gate === 'near') {
    // the skin's own weights, carried inwards: the mean over the skin round the vertex, the nearer the heavier,
    // so that what lies under a piece of skin moves as that skin does, and the armpit's two sides each keep theirs
    const hs = skin.headStart ?? skin.pos.length / 3, G = grid(skin.pos, hs, 0, 0.02), A = skin.armXY, sp = skin.pos;
    for (let i = 0; i < n; i++) {
      const px = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], x = Math.abs(px);
      const u = along(B.upper, x, y, z), f = along(B.fore, x, y, z);
      if (!((u.t > -0.5 && u.d < 0.3) || (f.t > -0.3 && f.d < 0.3))) continue;
      const j0 = G.nearest(px, y, z, 0.15);
      if (j0 < 0) continue;
      const d0 = G.nearest.d;
      let sw = 0, sx = 0, sy = 0;
      G.around(px, y, z, d0 * 1.25 + 0.008, (j, d2) => { const w = 1 / ((d2 + 4e-6) * (d2 + 4e-6)); sw += w; sx += w * A[j * 2]; sy += w * A[j * 2 + 1]; });
      if (sw === 0) { sx = A[j0 * 2]; sy = A[j0 * 2 + 1]; sw = 1; }
      out[i * 2] = Math.round(255 * clamp(sx / sw, 0, 1)); out[i * 2 + 1] = Math.round(255 * clamp(sy / sw, 0, 1));
    }
    return out;
  }
  const F = gate === 'skin' ? skinField(skin) : null;
  for (let m = 0; m < input.start.length - 1; m++) {
    for (let i = input.start[m]; i < input.start[m + 1]; i++) {
      const x = Math.abs(P[i * 3]), y = P[i * 3 + 1], z = P[i * 3 + 2];
      const u = along(B.upper, x, y, z), f = along(B.fore, x, y, z), hand = f.t > 1 && f.d < 0.15;
      let on = hand || (f.t > 0.5 && f.d < 0.15);
      if (!on) {
        if (!((u.t > 0 && u.d < 0.25) || (f.t > -0.12 && f.d < 0.25))) continue; // the rule gives nothing there anyway
        if (F) { F.signed(P[i * 3], y, z, 0.08); const j = F.signed.i; on = j >= 0 && skin.armOn[j] > 0; }
        else on = gate[m] > 0;
      }
      if (!on) continue;
      out[i * 2] = Math.round(255 * (hand ? 1 : smooth(u.t, 0, 0.45)));
      out[i * 2 + 1] = Math.round(255 * (hand ? 1 : smooth(f.t, -0.12, 0.12)));
    }
  }
  return out;
}

// ---------------------------------------------------------------- the baked file
// models/new/<sex>.fit.bin, little endian:
//   u32 'H3F1', u32 meshes, u32 vertices, f32 x0, y0, z0, f32 size      (28 bytes)
//   u32 per mesh: its vertex count (checked against the model when loaded)
//   u16 x, y, z per vertex: (world - origin) / size * 65535; x is counted from the other end ((1 - x)) in
//       meshes whose own matrix mirrors, so that their triangles keep facing outwards (src/fitted.js)
//   u8 armX, armY per vertex: aArm of the idle motion
export const FIT_MAGIC = 0x31463348; // 'H3F1': positions and arm weights
export const FIT_MAGIC2 = 0x32463348; // 'H3F2': the same, then one byte a vertex: how far under the skin it lies, in 0.1 mm (0..25.5 mm)
/** keep: per mesh, whether it goes into the file; mirrored: per mesh, whether its matrix mirrors. */
export function encodeFit(P, start, keep, mirrored, arm, room = null) {
  let meshes = 0, verts = 0;
  const lo = [9, 9, 9], hi = [-9, -9, -9];
  for (let m = 0; m < start.length - 1; m++) {
    if (!keep[m]) continue;
    meshes++; verts += start[m + 1] - start[m];
    for (let i = start[m]; i < start[m + 1]; i++) for (let k = 0; k < 3; k++) { const v = P[i * 3 + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  }
  const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) * 1.0001;
  const head = 28 + meshes * 4, buf = new ArrayBuffer(head + verts * 6 + verts * 2 + (room ? verts : 0)), dv = new DataView(buf);
  dv.setUint32(0, room ? FIT_MAGIC2 : FIT_MAGIC, true); dv.setUint32(4, meshes, true); dv.setUint32(8, verts, true);
  dv.setFloat32(12, lo[0], true); dv.setFloat32(16, lo[1], true); dv.setFloat32(20, lo[2], true); dv.setFloat32(24, size, true);
  const o = [dv.getFloat32(12, true), dv.getFloat32(16, true), dv.getFloat32(20, true)], sz = dv.getFloat32(24, true);
  const q = new Uint16Array(buf, head, verts * 3), a = new Uint8Array(buf, head + verts * 6, verts * 2), rm = room ? new Uint8Array(buf, head + verts * 8, verts) : null;
  let at = 0, k = 0;
  for (let m = 0; m < start.length - 1; m++) {
    if (!keep[m]) continue;
    dv.setUint32(28 + 4 * k++, start[m + 1] - start[m], true);
    for (let i = start[m]; i < start[m + 1]; i++, at++) {
      const x = (P[i * 3] - o[0]) / sz;
      q[at * 3] = Math.round(clamp(mirrored[m] ? 1 - x : x, 0, 1) * 65535);
      q[at * 3 + 1] = Math.round(clamp((P[i * 3 + 1] - o[1]) / sz, 0, 1) * 65535);
      q[at * 3 + 2] = Math.round(clamp((P[i * 3 + 2] - o[2]) / sz, 0, 1) * 65535);
      a[at * 2] = arm[i * 2]; a[at * 2 + 1] = arm[i * 2 + 1];
      if (rm) rm[at] = Math.round(clamp(room[i] * 10000, 0, 255));
    }
  }
  return buf;
}

/**
 * The other check: how far under each skin vertex the fitted surface lies (distance to the nearest fitted
 * vertex among `count` from `first`). Returns { d: Float32Array per skin vertex (metres, `reach` if nothing is
 * near), part: Uint8Array per skin vertex - 0 trunk and limbs, 1 head and neck above the chin, 2 hand, 3 foot }.
 */
export function cover(P, first, count, skin, L, reach = 0.03) {
  const G = grid(P, count, first, 0.008), sv = skin.pos.length / 3, d = new Float32Array(sv), part = new Uint8Array(sv), B = skeleton(L);
  for (let j = 0; j < sv; j++) {
    const x = skin.pos[j * 3], y = skin.pos[j * 3 + 1], z = skin.pos[j * 3 + 2];
    G.nearest(x, y, z, reach); d[j] = G.nearest.d;
    const f = along(B.fore, Math.abs(x), y, z);
    part[j] = j >= (skin.headStart ?? sv) || y > L.chin ? 1 : f.t > 1 && f.d < 0.15 ? 2 : y < L.A[1] ? 3 : 0;
  }
  return { d, part };
}

/**
 * A second opinion that does not lean on the nearest vertex: the winding number of the skin's triangles round a
 * point (1 inside a closed surface, 0 outside; the two shells overlap at the neck, where it reaches 2, and are
 * open at their rims, where it is fractional). Slow: for samples, not for every vertex.
 * points: Float32Array; returns Float32Array, one per point.
 */
export function winding(points, skin) {
  const n = points.length / 3, out = new Float32Array(n), P = skin.pos, I = skin.idx;
  for (let k = 0; k < n; k++) {
    const x = points[k * 3], y = points[k * 3 + 1], z = points[k * 3 + 2];
    let w = 0;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const ax = P[a] - x, ay = P[a + 1] - y, az = P[a + 2] - z, bx = P[b] - x, by = P[b + 1] - y, bz = P[b + 2] - z, cx = P[c] - x, cy = P[c + 1] - y, cz = P[c + 2] - z;
      const la = Math.sqrt(ax * ax + ay * ay + az * az), lb = Math.sqrt(bx * bx + by * by + bz * bz), lc = Math.sqrt(cx * cx + cy * cy + cz * cz);
      const det = ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
      const den = la * lb * lc + (ax * bx + ay * by + az * bz) * lc + (bx * cx + by * cy + bz * cz) * la + (cx * ax + cy * ay + cz * az) * lb;
      w += Math.atan2(det, den);
    }
    out[k] = w / (2 * Math.PI);
  }
  return out;
}
