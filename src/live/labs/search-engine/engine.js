/* The four versions of labs/search-engine in the browser: the same rules as the Rust code, line by line. Nothing here knows
   about pictures. Besides the hits a search tells its way: which lists it took, where the two fingers stood, how full every
   glass is. That is what the page draws. labs/search-engine/tests/page.rs compares answers, points and bytes with the real code. */

/* ---------- lib.rs ---------- */
export const words = (text) => text.split(/[^\p{L}\p{N}']+/u).map((w) => w.replaceAll("'", '').toLowerCase()).filter(Boolean);
export const question = (text) => [...new Set(words(text))].sort((a, b) => (a < b ? -1 : 1));
const best = (hits) => hits.sort((a, b) => b.score - a.score || a.doc - b.doc);

/* ---------- v0: two fingers. `walk` keeps every place where the fingers stood: [i, j, both the same?] ---------- */
export function both(a, b, walk = null) {
  const found = []; let i = 0, j = 0;
  while (i < a.length && j < b.length) { walk?.push([i, j, a[i] === b[j]]); if (a[i] === b[j]) { found.push(a[i]); i++; j++; } else if (a[i] < b[j]) i++; else j++; }
  return { found, read: i + j };
}

/* ---------- v3: steps and counts, 7 bits per byte ---------- */
export function put(n, out) { while (n > 127) { out.push((n & 127) | 128); n >>>= 7; } out.push(n); }
export function pack(list) { const out = []; let last = 0; for (const { doc, count } of list) { put(doc - last, out); put(count, out); last = doc; } return out; }
export function unpack(bytes) { const list = []; let doc = 0, at = 0; const take = () => { let n = 0; for (let shift = 0; ; shift += 7) { const b = bytes[at++]; n |= (b & 127) << shift; if (b < 128) return n; } }; while (at < bytes.length) { doc += take(); list.push({ doc, count: take() }); } return list; }

/* ---------- v2: how full is a glass, and how wide ---------- */
export const K1 = 1.2, B = .75;
export const bar = (count, length, k1 = K1, b = B) => count / (count + k1 * (1 - b + b * length));
export const rare = (having, all) => Math.log(1 + (all - having + .5) / (having + .5));

/* how: { sorted: false } v0 puts a new number at the end of a list, { fresh: false } v3 writes over its old file */
export function createIndex(version, how = {}) {
  const index = { version, lists: new Map(), lengths: new Map(), total: 0, file: null };
  const spot = (list, doc) => { let lo = 0, hi = list.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid].doc < doc) lo = mid + 1; else hi = mid; } return lo; };
  index.remove = (doc) => {
    if (version >= 2) { if (!index.lengths.has(doc)) return; index.total -= index.lengths.get(doc); index.lengths.delete(doc); }
    for (const [word, list] of index.lists) { if (version === 0) { const at = spot(list, doc); if (list[at]?.doc === doc) list.splice(at, 1); } else index.lists.set(word, list.filter((e) => e.doc !== doc)); if (!index.lists.get(word).length) index.lists.delete(word); }
  };
  index.add = (doc, text) => {
    index.remove(doc); const all = words(text); if (version >= 2) { index.lengths.set(doc, all.length); index.total += all.length; }
    for (const word of all) { if (!index.lists.has(word)) index.lists.set(word, []); const list = index.lists.get(word), at = spot(list, doc); if (list[at]?.doc === doc) list[at].count++; else if (version === 0 && how.sorted === false) list.push({ doc, count: 1 }); else list.splice(at, 0, { doc, count: 1 }); }
  };
  const compared = (doc) => index.lengths.get(doc) / (index.total / index.lengths.size), count = (word, doc) => index.lists.get(word)?.find((e) => e.doc === doc)?.count || 0;
  index.search = (query, { k1 = K1, b = B } = {}) => {
    const asked = question(query), way = { asked, walks: [] }, all = index.lengths.size; if (version === 0 && asked.some((w) => !index.lists.has(w))) return { hits: [], read: 0, way };
    const lists = asked.map((w) => ({ word: w, docs: (index.lists.get(w) || []).map((e) => e.doc) })).sort((p, q) => p.docs.length - q.docs.length); if (!lists.length) return { hits: [], read: 0, way };
    let docs = lists[0].docs, read = 0; for (const { word, docs: next } of lists.slice(1)) { const walk = [], step = both(docs, next, walk); way.walks.push({ from: way.walks.length ? null : lists[0].word, with: word, walk }); docs = step.found; read += step.read; }
    const hits = docs.map((doc) => { const parts = asked.map((word) => { const c = count(word, doc); if (version < 2) return { word, count: c, points: version ? c : 0 }; const full = bar(c, compared(doc), k1, b), wide = rare(index.lists.get(word).length, all); return { word, count: c, slow: k1 * (1 - b + b * compared(doc)), full, wide, points: full * wide }; }); return { doc, parts, score: parts.reduce((s, p) => s + p.points, 0) }; });
    return { hits: version ? best(hits) : hits, read, way };
  };
  index.bytes = () => [...index.lists.values()].reduce((s, list) => s + (version === 3 ? pack(list).length : list.length * (version ? 8 : 4)), 0);

  /* v3: the whole index in one file, and the way back */
  index.save = () => { index.file = { lengths: [...index.lengths], lists: [...index.lists].map(([w, l]) => [w, pack(l)]) }; };
  index.open = () => { index.lists = new Map(); index.lengths = new Map(); index.total = 0; if (!index.file) return; for (const [doc, n] of index.file.lengths) { index.lengths.set(doc, n); index.total += n; } for (const [w, bytes] of index.file.lists) index.lists.set(w, unpack(bytes)); };
  return index;
}
