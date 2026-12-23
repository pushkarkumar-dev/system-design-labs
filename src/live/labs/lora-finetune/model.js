/* The toy of labs/lora-finetune in the browser: the same word codes, the same base, the same training and the same rules
   for the servers as the Python code. Nothing here knows about pictures. The base and the first strips come out of a run
   of the lab (run.json, written by page_run.py). labs/lora-finetune/tests/test_page.py checks that the real code comes
   to the same words. */
import run from './run.json' with { type: 'json' };

export const SIZE = 64, ROOM = 128, LONGEST = 32, FILL = 0, END = 1, WEIGHTS = SIZE * SIZE, RUN = run;
export const QUESTIONS = run.questions, PLAIN = run.plain;

/* ---------- numbers out of the file ---------- */
const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)), floats = (s) => new Float32Array(bytes(s).buffer);
const signs = (s, by) => { const b = bytes(s); return Float32Array.from({ length: b.length * 8 }, (_, i) => (b[i >> 3] >> (i & 7) & 1 ? by : -by)); };
const READS = signs(run.codes.reads, 1 / 8), PLACE = signs(run.codes.place, 1 / 4), SAYS = signs(run.codes.says, 1); for (const back of [0, 1]) READS.fill(0, (back * ROOM + FILL) * SIZE, (back * ROOM + FILL + 1) * SIZE);
export const BASE = { id: 'base', W: floats(run.base) }, NEWER = { id: 'newer', W: floats(run.newer) }, START = floats(run.start), RANK = 4, ALPHA = 8;
/* the strips that the lab has trained, ready to use */
export const TRAINED = Object.fromEntries(Object.entries(run.voices).map(([k, v]) => [k, { A: floats(v.v1.A), B: floats(v.v1.B), rank: RANK, scaling: ALPHA / RANK, base: 'base', numbers: v.v1.learned }]));

/* ---------- words ---------- */
const words = [...run.words];
/* new words get the next free numbers. There is room for 128 */
export function learn(text) { for (const w of text.split(/\s+/).filter(Boolean)) if (!words.includes(w) && words.length < ROOM) words.push(w); }
export const encode = (text) => text.split(/\s+/).filter(Boolean).map((w) => words.indexOf(w)), decode = (ids) => ids.map((i) => words[i] ?? '?').join(' '), wordOf = (i) => words[i] ?? '?', known = () => [...words];
/* the last place belongs to the sentences of the visitor: forget() makes it free again */
export const forget = (n) => { words.length = Math.max(run.words.length, n); }, size = () => words.length;

/* ---------- the model: what it sees, and what it says ---------- */
/* its place in the text, the last word and the one before */
export function sees(ids) { const n = ids.length - 1, x = new Float64Array(SIZE), p = n * SIZE, a = ids[n] * SIZE, b = n ? (ROOM + ids[n - 1]) * SIZE : -1; for (let i = 0; i < SIZE; i++) x[i] = PLACE[p + i] + READS[a + i] + (b < 0 ? 0 : READS[b + i]); return x; }
export function through(W, x, out = new Float64Array(SIZE)) { for (let o = 0; o < SIZE; o++) { let s = 0; for (let i = 0; i < SIZE; i++) s += W[o * SIZE + i] * x[i]; out[o] = s; } return out; }
/* v1_lora.LoraLayer.forward: x goes through A into a few numbers, and through B back to 64 */
export function beside({ A, B, rank, scaling }, x, y) { for (let r = 0; r < rank; r++) { let s = 0; for (let i = 0; i < SIZE; i++) s += A[r * SIZE + i] * x[i]; s *= scaling; for (let o = 0; o < SIZE; o++) y[o] += B[o * rank + r] * s; } return y; }
export function best(y) { let top = -Infinity, word = 0; for (let w = 0; w < ROOM; w++) { let s = 0; for (let o = 0; o < SIZE; o++) s += SAYS[w * SIZE + o] * y[o]; if (s > top) { top = s; word = w; } } return word; }
/* one pass: the next word of one text */
export function next(ids, W, strips = null) { const x = sees(ids), y = through(W, x); if (strips) beside(strips, x, y); return best(y); }
/* generation.write */
export function write(question, W, strips = null, most = 20) { const ids = encode(question), n = ids.length; while (ids.length - n < most && ids.length < LONGEST) { const w = next(ids, W, strips); if (w === END) break; ids.push(w); } return decode(ids.slice(n)); }

/* ---------- training.train: every example at once, AdamW without decay, pushes not longer than 1 ---------- */
/* every place where the answer goes on: what the model sees there, and the word that is right */
function lessons(answers) { const out = []; QUESTIONS.forEach((q, k) => { const ids = encode(q), n = ids.length; for (const w of [...encode(answers[k]), END]) { out.push({ x: sees(ids), word: w }); ids.push(w); } if (ids.length > LONGEST) out.length -= ids.length - LONGEST; ids.length = n; }); return out; }
class Adam {
  constructor(lists, lr) { this.l = lists.map((w) => ({ w, m: new Float64Array(w.length), v: new Float64Array(w.length) })); this.lr = lr; this.t = 0; this.kept = lists.reduce((n, w) => n + 2 * w.length, 0); }
  step(pushes) { this.t++; let sum = 0; for (const g of pushes) for (let i = 0; i < g.length; i++) sum += g[i] * g[i]; const clip = Math.min(1, 1 / (Math.sqrt(sum) + 1e-6)), b1 = 1 - .9 ** this.t, b2 = Math.sqrt(1 - .999 ** this.t), lr = this.lr / b1; this.l.forEach(({ w, m, v }, k) => { const g = pushes[k]; for (let i = 0; i < w.length; i++) { const q = g[i] * clip; m[i] = .9 * m[i] + .1 * q; v[i] = .999 * v[i] + .001 * q * q; w[i] -= lr * m[i] / (Math.sqrt(v[i]) / b2 + 1e-8); } }); }
}
/* how surprised the model is by the right word, and the push on what came out of the matrix. A word that has practically no
   chance pushes nothing: leaving it out changes no digit that anybody sees, and is ten times faster */
const chance = new Float64Array(ROOM), CODE = Float64Array.from(SAYS);
function wrong(y, word, n, push) {
  let top = -Infinity, all = 0; for (let w = 0, k = 0; w < ROOM; w++) { let s = 0; for (let o = 0; o < SIZE; o++, k++) s += CODE[k] * y[o]; chance[w] = s; if (s > top) top = s; }
  for (let w = 0; w < ROOM; w++) all += chance[w] = Math.exp(chance[w] - top); push.fill(0); const p = chance[word] / all;
  for (let w = 0; w < ROOM; w++) { const d = (chance[w] / all - (w === word ? 1 : 0)) / n; if (d > 1e-12 || d < -1e-12) for (let o = 0, k = w * SIZE; o < SIZE; o++, k++) push[o] += d * CODE[k]; } return -Math.log(p + 1e-300) / n;
}

/* A training that goes one step at a time, so that the page can watch it. `strips: false` is v0_full.finetune: a copy, and
   every weight in it may move. With strips it is v1_lora.finetune: the base is frozen, only A and B learn. from: what A
   looks like before the first step. For rank 4 that is the lab's own A. In the second mission it is all zeros */
export function training(answers, { strips: thin = true, base = BASE, rank = RANK, alpha = ALPHA, steps = thin ? 100 : 60, lr = .02, random = Math.random, from = rank === RANK ? START : Float32Array.from({ length: rank * SIZE }, () => (random() * 2 - 1) / 8) } = {}) {
  const A = thin ? Float64Array.from(from) : null, B = thin ? new Float64Array(SIZE * rank) : null, W = thin ? base.W : Float64Array.from(base.W), scaling = alpha / rank;
  const s = { answers, steps, t: 0, losses: [], first: {}, done: false, learned: thin ? A.length + B.length : WEIGHTS }, rows = lessons(answers).map((r) => ({ ...r, y: thin ? through(W, r.x) : null })), gA = thin && new Float64Array(A.length), gB = thin && new Float64Array(B.length), gW = thin ? null : new Float64Array(WEIGHTS), pushes = thin ? [gA, gB] : [gW], adam = new Adam(thin ? [A, B] : [W], lr), y = new Float64Array(SIZE), push = new Float64Array(SIZE); s.kept = adam.kept;
  s.step = () => {
    let loss = 0; for (const g of pushes) g.fill(0);
    for (const q of rows) {
      if (thin) beside({ A, B, rank, scaling }, q.x, (y.set(q.y), y)); else through(W, q.x, y); loss += wrong(y, q.word, rows.length, push);
      if (thin) for (let r = 0; r < rank; r++) { let narrow = 0, back = 0; for (let i = 0; i < SIZE; i++) narrow += A[r * SIZE + i] * q.x[i]; for (let o = 0; o < SIZE; o++) { back += B[o * rank + r] * push[o]; gB[o * rank + r] += scaling * push[o] * narrow; } back *= scaling; for (let i = 0; i < SIZE; i++) gA[r * SIZE + i] += back * q.x[i]; }
      if (gW) for (let o = 0; o < SIZE; o++) { const p = push[o]; for (let i = 0; i < SIZE; i++) gW[o * SIZE + i] += p * q.x[i]; }
    }
    if (!s.t && thin) s.first = { A: gA.some((v) => v !== 0), B: gB.some((v) => v !== 0) }; adam.step(pushes); s.losses.push(loss); s.done = ++s.t >= steps; return loss;
  };
  /* the numbers as they are now */
  s.now = () => (thin ? { A: Float32Array.from(A), B: Float32Array.from(B), rank, scaling, base: base.id, numbers: A.length + B.length } : { W: Float32Array.from(W) }); return s;
}
/* the whole training in one go. film: the steps to keep a picture of */
export function finetune(answers, how = {}, film = []) { const t = training(answers, how), frames = film.includes(0) ? [t.now()] : []; while (!t.done) { t.step(); if (film.includes(t.t)) frames.push(t.now()); } const out = t.now(); return { ...out, losses: t.losses, film: frames, first: t.first, learned: t.learned, kept: t.kept, moved: out.W ? out.W.reduce((n, w, i) => n + (w !== BASE.W[i]), 0) : 0 }; }
/* what two strips add to every weight */
export function update({ A, B, rank, scaling }, out = new Float32Array(WEIGHTS)) { out.fill(0); for (let o = 0; o < SIZE; o++) for (let r = 0; r < rank; r++) { const b = B[o * rank + r] * scaling; if (b) for (let i = 0; i < SIZE; i++) out[o * SIZE + i] += b * A[r * SIZE + i]; } return out; }
/* v1_lora.merged: the strips pressed into a copy of the weights */
export function merged(base, strips) { const W = update(strips); for (let i = 0; i < WEIGHTS; i++) W[i] += base.W[i]; return W; }

/* ---------- the servers, one pass at a time ----------
   v0_full.WholeModels, v2_swap.AdapterServer and v3_batch.BatchServer. A customer is { W } in v0 and v1, and strips from
   v2 on. An answer is { customer, ids, words, worn }: `worn` are the strips it was written with, and in v3 it keeps the ones it started with.
   how.lock: false leaves out the lock of v2 */
export function createServer({ version, base = BASE, rows = 8, slots = 8, rank = RANK, how = {} }) {
  const s = { version, base, rank, customers: new Map(), waiting: [], active: [], wearing: null, swaps: 0, passes: 0, words: 0, turn: 0 };
  s.add = (name, model) => { if (version > 1 && model.base !== s.base.id) return false; s.customers.set(name, model); if (s.wearing === name) s.wearing = null; return true; };
  s.ask = (customer, question, more = {}) => { const a = { customer, question, ids: encode(question), words: [], done: false, ...more }; if (version === 3) a.strips = s.customers.get(customer); s.waiting.push(a); return a; };
  const wear = (name) => { if (s.wearing !== name) { s.wearing = name; s.worn = s.customers.get(name); s.swaps++; } };
  /* who gets a word in the next pass */
  s.come = () => {
    if (version === 3) while (s.waiting.length && s.active.length < rows) s.active.push(s.waiting.shift());
    else if (version === 2 && how.lock !== false) { if (!s.active.length && s.waiting.length) { s.active.push(s.waiting.shift()); wear(s.active[0].customer); } }
    else while (s.waiting.length) { const a = s.waiting.shift(); s.active.push(a); if (version === 2) wear(a.customer); }
    return version === 3 || !s.active.length ? s.active : [s.active[s.turn % s.active.length]];
  };
  s.pass = () => {
    const now = s.come(), out = []; if (!now.length) return out; s.passes++;
    for (const a of now) {
      const mine = version < 2 ? s.customers.get(a.customer) : version === 2 ? s.worn : a.strips, w = version < 2 ? next(a.ids, mine) : next(a.ids, s.base.W, mine); if (w === END) a.done = true; else { a.ids.push(w); a.words.push(w); s.words++; if (a.words.length >= 20 || a.ids.length >= LONGEST) a.done = true; } out.push([a, w]);
    }
    s.turn++; if (now.some((a) => a.done)) { const i = s.active.findIndex((a) => a.done); s.active = s.active.filter((a) => !a.done); if (version < 3) s.turn = s.active.length ? i % s.active.length : 0; } return out;
  };
  /* numbers_in_memory(): whole models, or one base and the strips. The stack of v3 has its full size from the start */
  s.numbers = () => (version < 2 ? s.customers.size * WEIGHTS : WEIGHTS + (version === 3 ? slots * s.rank * 2 * SIZE : [...s.customers.values()].reduce((n, c) => n + c.numbers, 0)));
  return s;
}
