/* The four tokenizers of the lab in small, with the same rules as labs/tokenizer/src: characters, byte pairs, byte pairs
   inside words, and the quick one. No pictures here. A token is a number, and `vocab` says which bytes it stands for.
   `work` counts pairs that were looked at, as pairs_read does in the lab. check.mjs compares all of it with the Python code. */
const UTF8 = new TextEncoder(), TEXT = new TextDecoder('utf-8');                    // a broken piece of a character becomes �
export const bytesOf = (s) => [...UTF8.encode(s)], textOf = (bytes) => TEXT.decode(new Uint8Array(bytes));
/* a word is an ending like 't, or letters, or digits, or other signs, each with at most one space in front, or spaces */
const WORDS = /'s|'t|'re|'ve|'m|'ll|'d| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+/gu;
export const split = (s) => s.match(WORDS) || [];

const key = (a, b) => a + ',' + b, two = (k) => k.split(',').map(Number);
export const pairs = (ids) => ids.slice(1).map((b, i) => key(ids[i], b));
/* the pair that is there most often. A tie goes to the higher numbers. null: no pair is there twice */
export function most(counts) {
  let best = null, n = 1; for (const [k, c] of counts) { if (c < 2 || c < n) continue; if (c > n || best === null) { best = k; n = c; continue; } const [a, b] = two(k), [p, q] = two(best); if (a > p || (a === p && b > q)) best = k; } return best;
}
/* from left to right: aaa becomes [aa]a */
export function merge(ids, pair, id) { const [a, b] = two(pair), out = []; for (let i = 0; i < ids.length; i++) if (ids[i] === a && ids[i + 1] === b) { out.push(id); i++; } else out.push(ids[i]); return out; }

/* v0: one token for each character it has seen. 0 is "unknown" */
export function characters(training) {
  const chars = ['<UNK>', ...[...new Set(training)].sort((a, b) => a.codePointAt(0) - b.codePointAt(0))], ids = new Map(chars.map((c, i) => [c, i]));
  return { version: 0, chars, size: chars.length, work: 0, encode: (s) => [...s].map((c) => ids.get(c) ?? 0), decode: (l) => l.map((i) => chars[i]).join(''), show: (i) => chars[i] };
}

/* v1 to v3. how: what a mission changed in the code. before: the tokenizer that this one takes the place of */
export function createTokenizer({ version = 3, training = '', rules = null, size = 300, how = {}, before = null } = {}) {
  if (!version) return characters(training);
  const T = { version, rules: new Map(), vocab: [], work: 0, looks: 0, cache: new Map(), parts: null, counts: new Map() };
  for (let i = 0; i < 256; i++) T.vocab.push([i]);
  const learn = (pair) => { const [a, b] = two(pair), id = T.vocab.length; T.rules.set(pair, id); T.vocab.push([...T.vocab[a], ...T.vocab[b]]); return id; };
  /* the text as pieces that glue cannot leave: the whole text, its words, or each different word once with a count */
  const start = (s) => (version === 1 ? [{ word: s, n: 1, ids: bytesOf(s) }] : version === 2 ? split(s).map((word) => ({ word, n: 1, ids: bytesOf(word) })) : [...split(s).reduce((m, w) => m.set(w, (m.get(w) || 0) + 1), new Map())].map(([word, n]) => ({ word, n, ids: bytesOf(word) })));
  const add = (p, sign) => { for (const k of pairs(p.ids)) { T.work++; T.counts.set(k, (T.counts.get(k) || 0) + sign * p.n); } };
  T.start = (s) => { T.parts = start(s); T.counts = new Map(); if (version === 3) T.parts.forEach((p) => add(p, 1)); return T; };
  /* one merge: { pair, id, times, touched } or null when no pair is there twice */
  T.step = () => {
    if (version < 3) { T.counts = new Map(); T.parts.forEach((p) => add(p, 1)); }
    const pair = most(T.counts); if (pair === null) return null; const times = T.counts.get(pair), id = learn(pair), touched = [];
    T.parts.forEach((p, i) => { if (!pairs(p.ids).includes(pair)) return; touched.push(i); if (version === 3) add(p, -1); p.ids = merge(p.ids, pair, id); if (version === 3) add(p, 1); }); return { pair, id, times, touched };
  };
  T.train = (s, vocab) => { T.start(s); while (T.vocab.length < vocab && T.step()); return T; };
  /* one word. looks: how many pairs were compared */
  T.word = (w) => {
    if (version === 3 && T.cache.has(w)) { T.looks++; return T.cache.get(w); } let ids = bytesOf(w);
    if (version < 3) for (const [pair, id] of T.rules) { T.looks += Math.max(0, ids.length - 1); ids = merge(ids, pair, id); }
    else for (;;) { const here = pairs(ids), known = here.filter((p) => T.rules.has(p)); T.looks += here.length; if (!known.length) break; const first = how.first === false ? known[0] : known.reduce((a, b) => (T.rules.get(b) < T.rules.get(a) ? b : a)); ids = merge(ids, first, T.rules.get(first)); }
    if (version === 3) T.cache.set(w, ids); return ids;
  };
  T.encode = (s) => (version === 1 ? T.word(s) : split(s).flatMap(T.word));
  T.decode = (ids) => (how.join === false ? ids.map((i) => textOf(T.vocab[i])).join('') : textOf(ids.flatMap((i) => T.vocab[i])));
  T.show = (id) => textOf(T.vocab[id]);
  Object.defineProperty(T, 'size', { get: () => T.vocab.length });
  /* a new training empties the cache, unless somebody took that line out */
  if (how.fresh === false && before?.cache) T.cache = before.cache;
  if (rules) rules.forEach(([a, b]) => learn(key(a, b))); else if (training) T.train(training, size);
  return T;
}
