/* The four versions of the lab in JavaScript, byte for byte the same as the Python code: check.mjs writes cases, and
   labs/model-quantizer/tests/test_page.py runs the real code on them. A matrix is a short list of weights here.
   Python works with 32 bit floats, so every result is rounded to one with Math.fround. */
const f32 = Math.fround, view = new DataView(new ArrayBuffer(4));
export const GROUP = 32;

/* numpy rounds a half to the even neighbour: 2.5 becomes 2 */
const round = (x) => { const r = Math.round(x); return Math.abs(x % 1) === .5 && r % 2 ? r - 1 : r; };
const toBytes = (x) => { view.setFloat32(0, x, true); return [0, 1, 2, 3].map((i) => view.getUint8(i)); };
const fromBytes = (b) => { b.forEach((v, i) => view.setUint8(i, v)); return view.getFloat32(0, true); };

/* a float in two bytes: 1 bit for the sign, 5 for the size, 10 for the digits */
export function toHalf(x) {
  view.setFloat32(0, x); const all = view.getUint32(0), sign = (all >>> 16) & 0x8000, e = ((all >>> 23) & 255) - 127, m = all & 0x7FFFFF;
  if (e > 15) return sign | 0x7C00; if (e < -25) return sign;
  const small = e < -14, full = small ? m | 0x800000 : m, cut = small ? -e - 1 : 13, rest = full & ((1 << cut) - 1), half = 1 << (cut - 1);
  let h = (small ? 0 : (e + 15) << 10) | (full >> cut); if (rest > half || (rest === half && h & 1)) h++; return sign | h;
}
export function fromHalf(h) { const e = (h >> 10) & 31, m = h & 1023, v = e === 0 ? m * 2 ** -24 : e === 31 ? (m ? NaN : Infinity) : (1024 + m) * 2 ** (e - 25); return h & 0x8000 ? -v : v; }

/* the rows of a matrix that share a scale, the last one filled up with zeros */
function groups(weights, size) { const out = []; for (let i = 0; i < weights.length; i += size) out.push(Array.from({ length: size }, (_, j) => weights[i + j] ?? 0)); return out; }
const farthest = (list) => list.reduce((best, w, i) => (Math.abs(w) > Math.abs(list[best]) ? i : best), 0);
const nibble = (level) => Math.trunc(level) & 15, signed = (n) => (n > 7 ? n - 16 : n);

/* The file, byte by byte. `map` says for each byte what it is: { scale: group } or { of: [weight, weight] }.
   how.abs === false and how.clip === false are the two missions: the line is taken out as in the lab. */
export function quantize(v, weights, { group = GROUP, how = {} } = {}) {
  const w = weights.map(f32), bytes = [], map = [], put = (b, what) => { bytes.push(b); map.push(what); };
  if (v < 2) {
    const top = Math.abs(w[farthest(w)]) || 1, scale = f32(top / (v ? 7 : 127)), levels = w.map((x) => round(f32(x / scale))); toBytes(scale).forEach((b) => put(b, { scale: 0 }));
    if (!v) levels.forEach((l, i) => put(l & 255, { of: [i] })); else pack(levels, put, w.length); return { bytes, map };
  }
  const rows = groups(w, v === 2 ? group : GROUP);
  if (v === 2) {
    const scales = rows.map((r) => f32((how.abs === false ? Math.max(...r) : Math.abs(r[farthest(r)])) / 7 || f32(1 / 7))); scales.forEach((s, g) => toBytes(s).forEach((b) => put(b, { scale: g })));
    pack(rows.flatMap((r, g) => r.map((x) => round(f32(x / scales[g])))), put, w.length); return { bytes, map };
  }
  rows.forEach((r, g) => {
    const scale = f32(r[farthest(r)] / -8), step = scale || 1, half = toHalf(scale), at = g * GROUP; put(half & 255, { scale: g }); put(half >> 8, { scale: g });
    const levels = r.map((x) => { const l = Math.floor(f32(f32(x / step) + 8.5)); return how.clip === false ? l : Math.min(15, l); });
    for (let j = 0; j < 16; j++) put((levels[j] | (levels[j + 16] << 4)) & 255, { of: [at + j, at + j + 16].filter((i) => i < w.length) });
  });
  return { bytes, map };
}
function pack(levels, put, count) { for (let i = 0; i < levels.length; i += 2) put(nibble(levels[i]) | (nibble(levels[i + 1] ?? 0) << 4), { of: [i, i + 1].filter((j) => j < count) }); }

/* Back again, from nothing but the bytes: the weights, the level of each, and the scale of each group */
export function restore(v, bytes, count, group = GROUP) {
  const size = v < 2 ? count : v === 2 ? group : GROUP, n = Math.ceil(count / size), scales = [], levels = [];
  if (v === 3) for (let g = 0; g < n; g++) { const b = bytes.slice(g * 18, g * 18 + 18); scales.push(f32(fromHalf(b[0] | (b[1] << 8)))); for (const hi of [0, 4]) for (let j = 0; j < 16; j++) levels.push(((b[2 + j] >> hi) & 15) - 8); }
  else { for (let g = 0; g < n; g++) scales.push(fromBytes(bytes.slice(4 * g, 4 * g + 4))); const body = bytes.slice(4 * n); if (v === 0) for (const b of body) levels.push(b > 127 ? b - 256 : b); else for (const b of body) levels.push(signed(b & 15), signed(b >> 4)); }
  levels.length = count; return { weights: levels.map((l, i) => f32(l * scales[Math.floor(i / size)])), levels, scales, size };
}

/* what one version makes of a row: the file, the weights that come back, and what was lost. `flip`: [byte, bit] is damaged in the file */
export function run(v, weights, o = {}) {
  const w = weights.map(f32), { bytes, map } = quantize(v, w, o), group = o.group ?? GROUP; if (o.flip) bytes[o.flip[0]] ^= 1 << o.flip[1];
  const back = restore(v, bytes, w.length, group), step = (i) => Math.abs(back.scales[Math.floor(i / back.size)]);
  return { v, w, bytes, map, ...back, step, bits: (8 * bytes.length) / w.length, low: v === 3 ? -8 : v ? -7 : -127, high: v ? 7 : 127 };
}
/* how much of these weights was lost: |difference| / |weights| */
export function lost(r, list = r.w.map((_, i) => i)) { let d = 0, all = 0; for (const i of list) { d += (r.w[i] - r.weights[i]) ** 2; all += r.w[i] ** 2; } return all ? Math.sqrt(d / all) : 0; }
/* The promise of the lab: a weight comes back at most half a step away. In v3 the one that would need level 8 gets 7, a whole step. */
export const wrong = (r) => r.w.map((x, i) => i).filter((i) => { const s = r.step(i), top = r.v === 3 && r.w[i] / r.scales[Math.floor(i / r.size)] > 7.4; return Math.abs(r.w[i] - r.weights[i]) > s * (top ? 1.01 : .51) + 1e-12; });
/* the weights whose ruler became useless: more than half of what they were is gone */
export function ruined(r, skip = []) { const out = [], size = r.size; for (let a = 0; a < r.w.length; a += size) { const list = r.w.map((_, i) => i).slice(a, a + size).filter((i) => !skip.includes(i)); if (list.length && lost(r, list) > .5) out.push(...list); } return out; }
/* bytes of a whole model with this version, all weights in one kind of ruler: the scales of v0 and v1 don't count there */
export const bitsOf = (v, group = GROUP) => (v === 0 ? 8 : v === 1 ? 4 : v === 2 ? 4 + 32 / group : 4.5);
