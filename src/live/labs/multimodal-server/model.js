/* The server of the lab, in small, with the same weights: run.json holds the numbers that labs/multimodal-server/scripts/page_run.py
   wrote out of data/weights.json. So every answer on the page is the model's own answer, and what it looks at is its real
   attention. The four versions count the places that go through the model, as the Python code does. */
import RUN from './run.json' with { type: 'json' };

export const SIDE = 4, SQUARES = 16, SQUARE = 14;
export const LETTERS = RUN.letters, WORDS = [...LETTERS, 'row', '1', '2', '3', '4', '?', '<end>'];
const END = WORDS.indexOf('<end>'), WIDTH = RUN.width, HEADS = RUN.heads, LAYERS = RUN.layers;
export const MADE = RUN.made;

const bytes = (s) => (typeof atob === 'function' ? Uint8Array.from(atob(s), (c) => c.charCodeAt(0)) : Uint8Array.from(Buffer.from(s, 'base64')));
const W = Object.fromEntries(Object.entries(RUN.tables).map(([name, t]) => { const b = bytes(t.data), short = new Int16Array(b.buffer, b.byteOffset, b.byteLength / 2); return [name, Float32Array.from(short, (v) => v * t.scale)]; }));

/* ---------- the pictures ---------- */
export const DOTS = RUN.font;    // for each letter seven rows of five dots, one number a row
/* 196 numbers of one square, -1 is ink and 1 is white, as `squares` gives them */
const square = (letter) => { const p = new Float32Array(SQUARE * SQUARE).fill(1); DOTS[letter].forEach((line, y) => { for (let x = 0; x < 5; x++) if ((line >> (4 - x)) & 1) for (const dy of [0, 1]) for (const dx of [0, 1]) p[(2 * y + dy) * SQUARE + 2 + 2 * x + dx] = -1; }); return p; };
/* a board: 16 letters, row by row */
export const board = (rows) => rows.map((r) => r.toUpperCase().padEnd(SIDE, '_').replace(/ /g, '_').slice(0, SIDE)).join('');
export const rowsOf = (b) => [0, 1, 2, 3].map((r) => b.slice(r * SIDE, r * SIDE + SIDE));

/* ---------- the model ---------- */
function linear(name, x, out) { const w = W[name + '.weight'], b = W[name + '.bias'], n = x.length, y = new Float32Array(out); for (let i = 0; i < out; i++) { let s = b[i]; for (let j = 0; j < n; j++) s += w[i * n + j] * x[j]; y[i] = s; } return y; }
function norm(name, x) { const w = W[name + '.weight'], b = W[name + '.bias'], n = x.length; let mean = 0, v = 0; for (const a of x) mean += a; mean /= n; for (const a of x) v += (a - mean) ** 2; const d = Math.sqrt(v / n + 1e-5); return Float32Array.from(x, (a, i) => ((a - mean) / d) * w[i] + b[i]); }
const add = (a, b) => Float32Array.from(a, (v, i) => v + b[i]);
const seen = new Map();
/* one square becomes one vector */
export function see(letter) { if (!seen.has(letter)) seen.set(letter, linear('see', square(letter), WIDTH)); return seen.get(letter); }
const word = (i) => W['words.weight'].subarray(i * WIDTH, (i + 1) * WIDTH);

/* x: the new places only. at: where they stand. past: keys and values of the places before. Returns the scores of the next
   word behind every new place, what to keep, and for the last place of the last layer how much it looks at each place */
export function run(x, at, past = null) {
  const size = WIDTH / HEADS, places = W['places.weight']; let h = x.map((v, i) => add(v, places.subarray(at[i] * WIDTH, (at[i] + 1) * WIDTH))), kept = [], look = null;
  for (let l = 0; l < LAYERS; l++) {
    const p = `blocks.${l}.`, qkv = h.map((v) => linear(p + 'qkv', norm(p + 'norm1', v), 3 * WIDTH)), before = past ? past[l] : { k: [], v: [] };
    const k = [...before.k, ...qkv.map((v) => v.subarray(WIDTH, 2 * WIDTH))], val = [...before.v, ...qkv.map((v) => v.subarray(2 * WIDTH))], old = before.k.length;
    kept.push({ k, v: val });
    h = h.map((v, i) => {
      const q = qkv[i].subarray(0, WIDTH), got = new Float32Array(WIDTH), mean = new Float64Array(old + i + 1);
      for (let head = 0; head < HEADS; head++) {
        const scores = []; let top = -Infinity;
        for (let j = 0; j <= old + i; j++) { let s = 0; for (let d = head * size; d < (head + 1) * size; d++) s += q[d] * k[j][d]; s /= Math.sqrt(size); scores.push(s); if (s > top) top = s; }
        let sum = 0; const e = scores.map((s) => { const a = Math.exp(s - top); sum += a; return a; });
        e.forEach((a, j) => { const share = a / sum; mean[j] += share / HEADS; for (let d = head * size; d < (head + 1) * size; d++) got[d] += share * val[j][d]; });
      }
      if (l === LAYERS - 1 && i === h.length - 1) look = [...mean];
      const y = add(v, linear(p + 'out', got, WIDTH)), m = linear(p + 'mlp.0', norm(p + 'norm2', y), 2 * WIDTH).map((a) => Math.max(0, a));
      return add(y, linear(p + 'mlp.2', m, WIDTH));
    });
  }
  const table = W['words.weight'], scores = h.map((v) => { const n = norm('norm', v); return Array.from({ length: WORDS.length }, (_, w) => { let s = 0; for (let d = 0; d < WIDTH; d++) s += n[d] * table[w * WIDTH + d]; return s; }); });
  return { scores, kept, look };
}
const best = (scores) => scores.indexOf(Math.max(...scores));

/* ---------- the four versions ----------
   Each gives: said, places (how many went through the model), and for every written word its steps:
   { word, places, look: [for each square], done: how many places went through at once } */
export const question = (row) => [WORDS.indexOf('row'), WORDS.indexOf(String(row)), WORDS.indexOf('?')];
const range = (from, n) => Array.from({ length: n }, (_, i) => from + i);
const average = (vs) => Float32Array.from({ length: WIDTH }, (_, d) => vs.reduce((s, v) => s + v[d], 0) / vs.length);

/* how: what a mission changed in the code. average: v1 takes the average instead of 16 tokens. file: the file's name */
export function answer(version, letters, row, cache = null, how = {}) {
  const squares = () => [...letters].map(see), asked = question(row), said = [], steps = []; let total = 0, reused = 0;
  const go = (x, at, past) => { total += x.length; return run(x, at, past); };
  const note = (r, sq, n) => { const w = best(r.scores.at(-1)); if (w !== END) { said.push(w); steps.push({ word: WORDS[w], places: n, look: sq(r.look) }); } return w; };
  if (version < 2) {
    const melted = !version || how.average, front = melted ? [average(squares())] : squares();
    while (said.length < SIDE) {
      const x = [...front, ...[...asked, ...said].map(word)], at = version ? range(0, x.length) : [0, ...range(SQUARES, x.length - 1)];
      if (note(go(x, at), (l) => (melted ? [l[0]] : l.slice(0, SQUARES)), x.length) === END) break;
    }
  } else {
    let r, sq = (l) => l.slice(0, SQUARES), first;
    if (version === 2) { const x = [...squares(), ...asked.map(word)]; r = go(x, range(0, x.length)); first = x.length; }
    else {
      const pictures = cache || pictureCache(), hit = pictures.find(letters, how.file);
      let kv = hit; if (hit) reused = SQUARES; else { kv = go(squares(), range(0, SQUARES)).kept; pictures.keep(letters, kv, how.file); }
      r = go(asked.map(word), range(SQUARES, asked.length), kv); first = asked.length + (hit ? 0 : SQUARES);
    }
    let w = note(r, sq, first), at = SQUARES + asked.length;
    while (w !== END && said.length < SIDE) { r = go([word(w)], [at++], r.kept); w = note(r, sq, 1); }
  }
  return { said: said.map((w) => WORDS[w]).join(''), places: total, reused, steps };
}

/* the cache of v3. `name` is what an entry is found by: the pixels of the picture, or (in a mission) its file name */
export function pictureCache({ room = 8, name = (letters) => letters } = {}) {
  const kept = new Map();
  return {
    kept,
    find: (letters, file) => { const k = name(letters, file), v = kept.get(k); if (v) { kept.delete(k); kept.set(k, v); } return v || null; },
    keep: (letters, kv, file) => { kept.set(name(letters, file), kv); while (kept.size > room) kept.delete(kept.keys().next().value); },
  };
}
