/* The lab's picture model in the browser: the same network, the same dice, the same training step as
   labs/sd-finetuner/src. A picture is one dot on a map. run.json brings the weights of the base model and what a real
   run of the Python code got. This file draws with them, and can train them itself. */
import run from './run.json' with { type: 'json' };

export const RUN = run;
export const TIMES = 1000, WIDTH = 64, SPREAD = .07, NEAR = .25, DOTS = 32;
const WORDS = ['a', 'sks', 'dog', 'cat'];
const ring = (x) => Array.from({ length: 6 }, (_, i) => [x + .8 * Math.cos(i * Math.PI / 3 + Math.PI / 2), .8 * Math.sin(i * Math.PI / 3 + Math.PI / 2)]);
export const DOGS = ring(-1.1), CATS = ring(1.1), YOURS = [-1.1, 0], BENS = [0, -.9];

/* ---------- the dice of PyTorch (mt19937), so that the page draws the numbers that the Python code draws ---------- */
export function dice(seed) {
  const s = new Uint32Array(624); s[0] = seed >>> 0; for (let i = 1; i < 624; i++) { const p = s[i - 1] ^ (s[i - 1] >>> 30); s[i] = (Math.imul(1812433253, p) + i) >>> 0; } let at = 624;
  const next = () => {
    if (at === 624) { for (let i = 0; i < 624; i++) { const y = (s[i] & 0x80000000) | (s[(i + 1) % 624] & 0x7fffffff); s[i] = s[(i + 397) % 624] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0); } at = 0; }
    let y = s[at++]; y ^= y >>> 11; y ^= (y << 7) & 0x9d2c5680; y ^= (y << 15) & 0xefc60000; return (y ^ (y >>> 18)) >>> 0;
  };
  const even = () => (next() & 0xffffff) / 0x1000000, below = (n) => next() % n;
  function normal(count) {                                               // Box and Muller, in blocks of 16 as torch does it
    const d = new Float64Array(count), block = (o) => { for (let j = 0; j < 8; j++) { const r = Math.sqrt(-2 * Math.log(Math.fround(1 - d[o + j]))), a = 2 * Math.PI * d[o + j + 8]; d[o + j] = Math.fround(r * Math.cos(a)); d[o + j + 8] = Math.fround(r * Math.sin(a)); } };
    for (let i = 0; i < count; i++) d[i] = even(); for (let i = 0; i < count - 15; i += 16) block(i);
    if (count % 16) { for (let i = count - 16; i < count; i++) d[i] = even(); block(count - 16); } return d;
  }
  return { below, normal, uniform: (n, from, to) => Float64Array.from({ length: n }, () => Math.fround(even() * (to - from) + from)) };
}

/* ---------- numbers out of the files ---------- */
const bytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
function half(text) {                                                    // two bytes for each number (fp16)
  const b = bytes(text), out = new Float64Array(b.length / 2);
  for (let i = 0; i < out.length; i++) { const h = b[2 * i] | (b[2 * i + 1] << 8), e = (h >> 10) & 31, m = h & 1023, v = e ? (1 + m / 1024) * 2 ** (e - 15) : m / 1024 * 2 ** -14; out[i] = h & 0x8000 ? -v : v; }
  return out;
}
const read = (name) => half(run.base[name].numbers);
export const BASE = {
  codes: read('codes'), w: [read('enter.weight'), read('hidden.0.weight'), read('hidden.1.weight'), read('leave.weight')],
  b: [read('enter.bias'), read('hidden.0.bias'), read('hidden.1.bias'), read('leave.bias')], A: null, B: null,
};
export const movedOf = (v) => ({ most: run.versions[v].moved.most, numbers: bytes(run.versions[v].moved.numbers) });
const copy = (m) => ({ codes: m.codes, w: m.w.map((x) => x.slice()), b: m.b.map((x) => x.slice()), A: m.A?.map((x) => x.slice()) || null, B: m.B?.map((x) => x.slice()) || null });
export const caption = (m, text) => { const c = new Float64Array(8); for (const word of text.split(' ')) { const at = WORDS.indexOf(word); if (at < 0) throw new Error(`the toy only knows the words ${WORDS.join(', ')}`); for (let i = 0; i < 8; i++) c[i] += m.codes[at * 8 + i]; } return c; };

/* ---------- the noise plan of Stable Diffusion 1.5 ---------- */
export const LEFT = (() => { const out = new Float64Array(TIMES), from = Math.sqrt(.00085), to = Math.sqrt(.012); let left = 1; for (let i = 0; i < TIMES; i++) { const beta = (from + (to - from) * i / (TIMES - 1)) ** 2; left *= 1 - beta; out[i] = left; } return out; })();
const even = (v) => { const f = Math.floor(v); return v - f > .5 || (v - f === .5 && f % 2) ? f + 1 : f; };   // torch rounds a half to the even number
export const VISITS = Array.from({ length: 25 }, (_, i) => even(999 - i * 999 / 24));

/* ---------- one pass of the network. keep: where to write down what training needs ---------- */
const RANK = 4, x0 = new Float64Array(18), acts = [0, 1, 2].map(() => new Float64Array(WIDTH)), hs = [0, 1, 2].map(() => new Float64Array(WIDTH)), narrows = [new Float64Array(8), new Float64Array(8)];
const silu = (a) => a / (1 + Math.exp(-a));
/* The two loops that take nearly all the time, four numbers at once: a row times a list, and a list added to a row. */
function dot(w, off, x, n) { let a = 0, b = 0, c = 0, d = 0, i = 0; for (; i + 3 < n; i += 4) { a += w[off + i] * x[i]; b += w[off + i + 1] * x[i + 1]; c += w[off + i + 2] * x[i + 2]; d += w[off + i + 3] * x[i + 3]; } for (; i < n; i++) a += w[off + i] * x[i]; return a + b + (c + d); }
function add(to, at, from, off, g, n) { let i = 0; for (; i + 3 < n; i += 4) { to[at + i] += g * from[off + i]; to[at + i + 1] += g * from[off + i + 1]; to[at + i + 2] += g * from[off + i + 2]; to[at + i + 3] += g * from[off + i + 3]; } for (; i < n; i++) to[at + i] += g * from[off + i]; }
export function forward(m, x, y, time, code, out) {
  const t = time / TIMES * Math.PI; x0[0] = x; x0[1] = y; for (let k = 0; k < 4; k++) { const w = t * [.5, 1, 2, 4][k]; x0[2 + k] = Math.sin(w); x0[6 + k] = Math.cos(w); } for (let k = 0; k < 8; k++) x0[10 + k] = code[k];
  const enter = m.w[0], first = hs[0], a0 = acts[0]; for (let r = 0; r < WIDTH; r++) { const sum = m.b[0][r] + dot(enter, r * 18, x0, 18); a0[r] = sum; first[r] = silu(sum); }
  for (let l = 0; l < 2; l++) {
    const W = m.w[l + 1], h = hs[l], next = hs[l + 1], a = acts[l + 1], narrow = narrows[l];
    if (m.A) for (let k = 0; k < RANK; k++) narrow[k] = dot(m.A[l], k * WIDTH, h, WIDTH);
    for (let r = 0; r < WIDTH; r++) { let sum = m.b[l + 1][r] + dot(W, r * WIDTH, h, WIDTH); if (m.A) sum += dot(m.B[l], r * RANK, narrow, RANK); a[r] = sum; next[r] = h[r] + silu(sum); }
  }
  const last = hs[2], leave = m.w[3]; for (let r = 0; r < 2; r++) out[r] = m.b[3][r] + dot(leave, r * WIDTH, last, WIDTH);
  return out;
}

/* ---------- drawing: DDIM, 25 of the 1,000 times ---------- */
export function draw(m, text, count = DOTS, { seed = 0, frames = false } = {}) {
  const x = dice(seed).normal(2 * count), code = caption(m, text), eps = [0, 0], film = frames ? [x.slice()] : null;
  for (let i = 0; i < VISITS.length; i++) {
    const left = LEFT[VISITS[i]], next = i + 1 < VISITS.length ? LEFT[VISITS[i + 1]] : 1;
    for (let p = 0; p < count; p++) {
      forward(m, x[2 * p], x[2 * p + 1], VISITS[i], code, eps);
      for (let d = 0; d < 2; d++) { const clean = (x[2 * p + d] - Math.sqrt(1 - left) * eps[d]) / Math.sqrt(left); x[2 * p + d] = Math.sqrt(next) * clean + Math.sqrt(1 - next) * eps[d]; }
    }
    if (film) film.push(x.slice());
  }
  return frames ? film : x;
}

/* ---------- reading a map ---------- */
const close = (x, y, p) => (x - p[0]) ** 2 + (y - p[1]) ** 2 < NEAR * NEAR;
export const share = (d, p) => { let n = 0; for (let i = 0; i < d.length; i += 2) if (close(d[i], d[i + 1], p)) n++; return n / (d.length / 2); };
export const breedsLeft = (d, breeds = DOGS) => breeds.filter((b) => share(d, b) >= .03).length;
/* which place a dot shows: 0..5 a breed of dogs, 6..11 of cats, 12 your dog, 13 Ben's, -1 nothing */
export const what = (x, y, mine = YOURS, ben = BENS) => { if (close(x, y, mine)) return 12; if (close(x, y, ben)) return 13; for (let i = 0; i < 6; i++) { if (close(x, y, DOGS[i])) return i; if (close(x, y, CATS[i])) return 6 + i; } return -1; };

/* ---------- training, the same step as src/training.py ---------- */
export function pictures(seed = 5, at = YOURS) { const n = dice(seed).normal(10); return Array.from({ length: 5 }, (_, i) => [at[0] + .05 * n[2 * i], at[1] + .05 * n[2 * i + 1]]); }
export const PHOTOS = run.photos;

/* lessons: [{ caption, pictures: [[x, y]] }]. strips: freeze the model and learn two thin strips beside it (v3).
   Returns a training that is moved on with step(n), and its model. */
export function training(start, lessons, { strips = false, lr = strips ? .01 : .001, seed = 0, random = false } = {}) {
  const m = copy(start);
  if (strips) { const roll = dice(0); m.A = []; m.B = []; for (let l = 0; l < 2; l++) { m.A.push(roll.uniform(RANK * WIDTH, -1 / 8, 1 / 8)); m.B.push(random ? roll.uniform(WIDTH * RANK, -.5, .5) : new Float64Array(WIDTH * RANK)); } }
  const learns = strips ? [...m.A, ...m.B] : [...m.w, ...m.b], grads = learns.map((p) => new Float64Array(p.length)), M = grads.map((g) => g.slice()), V = grads.map((g) => g.slice());
  const gw = strips ? null : grads.slice(0, 4), gb = strips ? null : grads.slice(4), gA = strips ? grads.slice(0, 2) : null, gB = strips ? grads.slice(2) : null;
  const roll = dice(seed), out = [0, 0], codes = lessons.map((l) => caption(m, l.caption)), gh = new Float64Array(WIDTH), ga = new Float64Array(WIDTH), gn = new Float64Array(RANK);
  let done = 0, loss = 0;
  function sample(code, px, py, time, ex, ey) {
    const left = LEFT[time], a = Math.sqrt(left), s = Math.sqrt(1 - left); forward(m, a * px + s * ex, a * py + s * ey, time, code, out);
    const e0 = out[0] - ex, e1 = out[1] - ey, B = 32; loss += (e0 * e0 + e1 * e1) / (2 * B);
    const g0 = e0 / B, g1 = e1 / B, leave = m.w[3], last = hs[2];
    for (let c = 0; c < WIDTH; c++) gh[c] = leave[c] * g0 + leave[WIDTH + c] * g1;
    if (gw) { add(gw[3], 0, last, 0, g0, WIDTH); add(gw[3], WIDTH, last, 0, g1, WIDTH); gb[3][0] += g0; gb[3][1] += g1; }
    for (let l = 1; l >= 0; l--) {
      const act = acts[l + 1], h = hs[l], W = m.w[l + 1];
      for (let r = 0; r < WIDTH; r++) { const sg = 1 / (1 + Math.exp(-act[r])); ga[r] = gh[r] * (sg + act[r] * sg * (1 - sg)); }
      if (gw) for (let r = 0; r < WIDTH; r++) { add(gw[l + 1], r * WIDTH, h, 0, ga[r], WIDTH); gb[l + 1][r] += ga[r]; }
      for (let r = 0; r < WIDTH; r++) add(gh, 0, W, r * WIDTH, ga[r], WIDTH);
      if (m.A) {
        const A = m.A[l], B = m.B[l], narrow = narrows[l]; gn.fill(0);
        for (let r = 0; r < WIDTH; r++) { add(gB[l], r * RANK, narrow, 0, ga[r], RANK); add(gn, 0, B, r * RANK, ga[r], RANK); }
        for (let k = 0; k < RANK; k++) { add(gA[l], k * WIDTH, h, 0, gn[k], WIDTH); add(gh, 0, A, k * WIDTH, gn[k], WIDTH); }
      }
    }
    if (gw) { const G = gw[0], first = acts[0]; for (let r = 0; r < WIDTH; r++) { const sg = 1 / (1 + Math.exp(-first[r])), g = gh[r] * (sg + first[r] * sg * (1 - sg)); gb[0][r] += g; add(G, r * 18, x0, 0, g, 18); } }
  }
  function one() {
    for (const g of grads) g.fill(0); loss = 0;
    lessons.forEach((lesson, i) => {
      const which = Array.from({ length: 32 }, () => roll.below(lesson.pictures.length)), times = Array.from({ length: 32 }, () => roll.below(TIMES)), noise = roll.normal(64);
      for (let p = 0; p < 32; p++) { const pic = lesson.pictures[which[p]]; sample(codes[i], pic[0], pic[1], times[p], noise[2 * p], noise[2 * p + 1]); }
    });
    done++;
    const c1 = 1 - .9 ** done, c2 = 1 - .999 ** done;
    learns.forEach((p, k) => { const g = grads[k], mm = M[k], vv = V[k]; for (let i = 0; i < p.length; i++) { mm[i] = .9 * mm[i] + .1 * g[i]; vv[i] = .999 * vv[i] + .001 * g[i] * g[i]; p[i] -= lr * (mm[i] / c1) / (Math.sqrt(vv[i] / c2) + 1e-8); } });
  }
  return { model: m, get done() { return done; }, get loss() { return loss; }, step(n = 1) { for (let i = 0; i < n; i++) one(); return m; } };
}

/* ---------- the four versions: what each one puts into the lesson ---------- */
const drawnBy = new WeakMap();                                          // the same model draws the same dogs, so once is enough
export const ordinary = (model, count = 200) => {
  let known = drawnBy.get(model); if (!known) drawnBy.set(model, known = {});
  if (!known[count]) { const d = draw(model, 'a dog', count); known[count] = Array.from({ length: count }, (_, i) => [d[2 * i], d[2 * i + 1]]); }
  return known[count];
};
export function lessonsOf(version, photos = PHOTOS, others = []) {
  const yours = { caption: version ? 'a sks dog' : 'a dog', pictures: photos };
  return others.length ? [yours, { caption: 'a dog', pictures: others }] : [yours];
}
export function teach(version, { from = BASE, photos = PHOTOS, count = version >= 2 ? 200 : 0 } = {}) {
  return training(from, lessonsOf(version, photos, count ? ordinary(from, count) : []), { strips: version === 3 });
}
