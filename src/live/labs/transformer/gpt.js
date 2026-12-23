/* The model of this lab in JavaScript. Nothing is made up here: the weights in run.json were trained with the lab's Python
   code (labs/transformer/page/make.py), and the steps and their names are those of src/v0_attention.py to src/v3_kv_cache.py.
   So the page gets the numbers that PyTorch gets: check.mjs writes some of them down, and labs/transformer/tests/test_page.py
   compares them. No pictures here: every function hands out what a picture needs. */

/* ---------- the weights ---------- */
const fromText = (text, Kind) => new Kind(Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer);

/** One model of run.json, ready to run: a whole number from -127 to 127 for each weight, and one scale for each row */
export function load(run, name) {
  const { tables, scales, numbers, ...about } = run.models[name], whole = fromText(numbers, Int8Array), scale = fromText(scales, Float32Array), table = {}; let at = 0, row = 0;
  for (const [key, rows, cols] of tables) { const data = new Float32Array(rows * cols); for (let i = 0; i < data.length; i++) data[i] = whole[at++] * scale[row + Math.floor(i / cols)]; row += rows; table[key] = { rows, cols, data }; }
  table['lm_head.weight'] ??= table['token_emb.weight']; return { name, ...about, table };   // v2 reads and guesses with one table
}

/* ---------- arithmetic. x is a list of words, and a word is a row of numbers ---------- */
function linear(model, name, x) {
  const { rows, cols, data } = model.table[name + '.weight'], bias = model.table[name + '.bias']?.data;
  return x.map((word) => { const out = new Float64Array(rows); for (let r = 0, i = 0; r < rows; r++) { let sum = bias ? bias[r] : 0; for (let c = 0; c < cols; c++) sum += data[i++] * word[c]; out[r] = sum; } return out; });
}
const lookUp = (model, name, ids) => { const { cols, data } = model.table[name + '.weight']; return ids.map((n) => Float64Array.from(data.subarray(n * cols, (n + 1) * cols))); };
const add = (a, b) => a.map((word, i) => word.map((n, j) => n + b[i][j]));
/** Every word gets a mean of 0 and a spread of 1, then a learned stretch and shift */
function norm(model, name, x) {
  const stretch = model.table[name + '.weight'].data, shift = model.table[name + '.bias'].data;
  return x.map((word) => { let mean = 0, square = 0; for (const n of word) mean += n / word.length; for (const n of word) square += (n - mean) ** 2 / word.length; const spread = Math.sqrt(square + 1e-5); return word.map((n, i) => (n - mean) / spread * stretch[i] + shift[i]); });
}
const gelu = (n) => .5 * n * (1 + Math.tanh(Math.sqrt(2 / Math.PI) * (n + .044715 * n ** 3)));
export function softmax(scores) { const top = Math.max(...scores), powers = Array.from(scores, (n) => Math.exp(n - top)), sum = powers.reduce((a, b) => a + b, 0); return powers.map((n) => n / sum); }

/* ---------- v0_attention.py ---------- */
/** One head looks back. q belongs to the words that ask, k and v to those that answer. `start` is the place of the first
    word that asks: not 0 when a cache is used. Gives every step on the way: products, scores, weights, what was seen */
export function attention(q, k, v, { start = 0, mask = true } = {}) {
  const root = Math.sqrt(q[0].length), products = q.map((ask) => k.map((label) => { let sum = 0; for (let i = 0; i < ask.length; i++) sum += ask[i] * label[i]; return sum; }));
  const scores = products.map((row, i) => row.map((n, j) => (mask && j > start + i ? -Infinity : n / root))), weights = scores.map(softmax);
  const seen = weights.map((row) => { const mix = new Float64Array(v[0].length); row.forEach((w, j) => { if (w) for (let c = 0; c < mix.length; c++) mix[c] += w * v[j][c]; }); return mix; });
  return { products, scores, weights, seen };
}

/* ---------- v1_transformer_block.py ---------- */
const blocksOf = (model) => (model.version === 1 ? ['block'] : Array.from({ length: model.config.n_layer }, (_, i) => `blocks.${i}`));
function split(model, block, x) {
  const { n_head: heads, n_embd: width } = model.config, size = width / heads, all = linear(model, block + '.attn.qkv', x), part = (which, h) => all.map((word) => word.subarray(which * width + h * size, which * width + (h + 1) * size));
  return Array.from({ length: heads }, (_, h) => ({ q: part(0, h), k: part(1, h), v: part(2, h) }));
}
const join = (model, block, heads) => linear(model, block + '.attn.out', heads[0].seen.map((_, i) => Float64Array.from(heads.flatMap((h) => [...h.seen[i]]))));

/* ---------- v3_kv_cache.py ---------- */
/** The keys and values of one text, for every block and head. `length`: how many words are in here. What lies behind them is old */
export class Cache {
  constructor(model) { this.length = 0; this.kept = blocksOf(model).map(() => Array.from({ length: model.config.n_head }, () => ({ k: [], v: [] }))); }
  add(layer, head, k, v) { const kept = this.kept[layer][head], end = this.length + k.length; k.forEach((word, i) => { kept.k[this.length + i] = word; }); v.forEach((word, i) => { kept.v[this.length + i] = word; }); return [kept.k.slice(0, end), kept.v.slice(0, end)]; }
}

/** The forward pass for the words `ids`. With a cache they are the new ones, and the words before them are remembered.
    Gives { logits, looks, wide, path }: a score for each next word, what attention() found in each block and head, the switches
    of each MLP, and the numbers of every word after each addition: the word, + its place, + what it saw, + what it thought … */
export function read(model, ids, cache = null) {
  if (model.version === 0) { const x = lookUp(model, 'token_emb', ids), [q, k, v] = ['query', 'key', 'value'].map((n) => linear(model, n, x)), head = attention(q, k, v, model); return { logits: linear(model, 'lm_head', head.seen), looks: [[head]], wide: [], path: [x] }; }
  const start = cache ? cache.length : 0, end = start + ids.length, { mask } = model, wide = [], path = []; if (end > model.config.context_length) throw new RangeError(`${end} words do not fit into a window of ${model.config.context_length}`);
  let x = lookUp(model, 'token_emb', ids); const plus = (more) => { x = add(x, more); path.push(x); }; path.push(x); plus(lookUp(model, 'pos_emb', ids.map((_, i) => start + i)));
  const looks = blocksOf(model).map((block, layer) => {
    const heads = split(model, block, norm(model, block + '.norm1', x)).map(({ q, k, v }, h) => { const [allK, allV] = cache ? cache.add(layer, h, k, v) : [k, v]; return attention(q, allK, allV, { start, mask }); });
    plus(join(model, block, heads)); const open = linear(model, block + '.mlp.grow', norm(model, block + '.norm2', x)).map((word) => word.map(gelu)); wide.push(open); plus(linear(model, block + '.mlp.shrink', open)); return heads;
  });
  if (cache) cache.length = end; return { logits: linear(model, 'lm_head', norm(model, 'norm', x)), looks, wide, path };
}

/* ---------- sample() in v2_gpt.py ---------- */
/** The chance of every word. temperature 0 gives all of it to the best one, topK keeps only the k best */
export function chances(logits, { temperature = 1, topK = 0 } = {}) {
  const order = [...logits.keys()].sort((a, b) => logits[b] - logits[a] || a - b), best = order.slice(0, temperature === 0 ? 1 : topK || order.length), shares = softmax(best.map((i) => logits[i] / (temperature || 1))), out = new Array(logits.length).fill(0);
  best.forEach((word, i) => { out[word] = shares[i]; }); return out;
}
export function pick(chance, random) { let left = random(); for (let i = 0; i < chance.length; i++) { left -= chance[i]; if (left < 0) return i; } return chance.indexOf(Math.max(...chance)); }
export const best = (list) => { let b = 0; for (let i = 1; i < list.length; i++) if (list[i] > list[b]) b = i; return b; };
