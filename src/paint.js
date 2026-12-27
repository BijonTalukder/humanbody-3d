// The muscle paint of a skin body: which muscle lies under every vertex of the skin, where its borders are, and how
// its fibres run. Made by tools/paint-dev.js from the anatomy fitted inside the body, read here by src/body.js.
//
// models/new/<sex>.paint.bin, little endian:
//   u32  magic 'H3P1'
//   u32  n       vertices of the skin mesh, as the app's loader gives them
//   u32  hash    of their positions (hashPositions): a mesh that was rebuilt with the same count is still refused
//   u32  bytes   of the table that follows (JSON, UTF-8, padded with spaces to a multiple of 4)
//   JSON { cap, unit, names: [ { c }, { t, p, s, k, m, c }, ... ] }
//          names[id]: t title and p part as parseName gives them (muscleOf(t, p)), s 'Left' | 'Right' | '',
//          k kind ('muscle' | 'tendon' | 'ligament' | 'cartilage'), m the first id of the same muscle (title and side),
//          c the colour of the muscle, 0..7: muscles that meet have different ones (see body.js: aMs).
//          names[0] is "no muscle near under the skin" (bone, fascia) and only has c.
//   u16  id[n]       index into names
//   i16  u[n]        the stripe coordinate, in steps of `unit` metres: it changes across the fibres and stays the same
//                    along them, so stripes of f(u) are the fibres
//   u8   dist[n]     distance along the skin to the nearest border between two muscles, 0..255 for 0..cap metres
//   u8   tendon[n]   0..255: how much of what lies under the vertex is tendon, aponeurosis or bare bone
//   i8   fibre[3n]   the fibre direction, a unit vector in the skin's tangent plane (x127). Not needed to draw
//                    (the stripes come from u); kept for checks and for what comes later.
export const PAINT_MAGIC = 0x31503348;

/** A number that changes when any vertex moves by a tenth of a millimetre or the order changes. */
export function hashPositions(pos, n = pos.length / 3) {
  let h = 0x811c9dc5;
  for (let i = 0; i < n * 3; i++) {
    h ^= Math.round(pos[i] * 1e4) & 0xffff;
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function encodePaint({ n, hash, table, id, u, dist, tendon, fibre }) {
  let json = new TextEncoder().encode(JSON.stringify(table));
  const padded = new Uint8Array(Math.ceil(json.length / 4) * 4).fill(32);
  padded.set(json); json = padded;
  const n2 = n + (n & 1); // the 8 bit arrays start on an even byte whatever n is
  const buf = new ArrayBuffer(16 + json.length + n2 * 2 * 2 + n * 5);
  const dv = new DataView(buf);
  dv.setUint32(0, PAINT_MAGIC, true); dv.setUint32(4, n, true); dv.setUint32(8, hash, true); dv.setUint32(12, json.length, true);
  new Uint8Array(buf, 16, json.length).set(json);
  let at = 16 + json.length;
  new Uint16Array(buf, at, n).set(id); at += n2 * 2;
  new Int16Array(buf, at, n).set(u); at += n2 * 2;
  new Uint8Array(buf, at, n).set(dist); at += n;
  new Uint8Array(buf, at, n).set(tendon); at += n;
  new Int8Array(buf, at, n * 3).set(fibre);
  return buf;
}

/** Reads a paint file for a mesh of `n` vertices at `pos`; throws when it was made for another mesh. */
export function decodePaint(buf, pos, n) {
  const dv = new DataView(buf);
  if (buf.byteLength < 16 || dv.getUint32(0, true) !== PAINT_MAGIC) throw new Error('not a paint file');
  const count = dv.getUint32(4, true), hash = dv.getUint32(8, true), bytes = dv.getUint32(12, true);
  if (count !== n) throw new Error(`the paint was made for a mesh of ${count} vertices, this one has ${n}: bake it again (tools/paint-dev.js)`);
  const now = hashPositions(pos, n);
  if (hash !== now) throw new Error(`the paint was made for another shape of this mesh (hash ${hash}, now ${now}): bake it again (tools/paint-dev.js)`);
  const n2 = n + (n & 1);
  if (buf.byteLength !== 16 + bytes + n2 * 4 + n * 5) throw new Error('the paint file is cut short');
  const table = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 16, bytes)));
  let at = 16 + bytes;
  const id = new Uint16Array(buf, at, n); at += n2 * 2;
  const u = new Int16Array(buf, at, n); at += n2 * 2;
  const dist = new Uint8Array(buf, at, n); at += n;
  const tendon = new Uint8Array(buf, at, n); at += n;
  const fibre = new Int8Array(buf, at, n * 3);
  return { n, table, names: table.names, cap: table.cap, unit: table.unit, id, u, dist, tendon, fibre };
}
