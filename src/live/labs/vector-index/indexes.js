/* The four indexes of labs/vector-index in the browser: the same rules as the Rust code, line by line, and the same
   numbers of 32 bits (Math.fround), so that both find the same points. Nothing here knows about pictures.
   Besides its hits a search tells its way: which cells it opened, where it walked, what it read. That is what the page draws.
   labs/vector-index/tests/page.rs compares the answers with the real code. */
const f = Math.fround;

/* mulberry32, as Rng in lib.rs */
export const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/* one point near `middle`: four random numbers added up, so most points land close to it */
export const around = (middle, spread, random) => middle.map((m) => { const off = random() + random() + random() + random() - 2; return f(m + off * spread); });
export function distance(a, b) { if (a.length !== b.length) throw new Error('vectors of different length'); let sum = 0; for (let i = 0; i < a.length; i++) { const d = f(a[i] - b[i]); sum = f(sum + f(d * d)); } return sum; }
/* sorts by distance and keeps the first k. Equal distances: the older point first */
export const closest = (hits, k) => hits.sort((a, b) => a.dist - b.dist || a.id - b.id).slice(0, k);
/* a question that counts how many whole vectors it was compared with */
const ask = (v) => ({ v, measured: 0, measure(id, point) { this.measured++; return { id, dist: distance(v, point) }; } });
const near = (query, centres, open) => closest(centres.map((c, i) => query.measure(i, c)), open).map((h) => h.id);
export function nearest(centres, point) { let best = 0; for (let c = 1; c < centres.length; c++) if (distance(centres[c], point) < distance(centres[best], point)) best = c; return best; }

/* k-means. `rounds` gets the centres after every round, for the picture */
export function centresOf(points, count, rounds = null) {
  count = Math.min(count, points.length); let centres = Array.from({ length: count }, (_, i) => points[Math.floor(i * points.length / count)].slice()); rounds?.push(centres);
  for (let round = 0; round < 10; round++) {
    const groups = centres.map(() => []); for (const p of points) groups[nearest(centres, p)].push(p);
    centres = centres.map((c, i) => (groups[i].length ? c.map((_, d) => f(groups[i].reduce((s, p) => f(s + p[d]), 0) / groups[i].length)) : c)); rounds?.push(centres);
  }
  return centres;
}

/* v0: every point */
function every() {
  const index = { points: [], add(p) { index.points.push(p); return index.points.length - 1; } };
  index.search = (q, k) => { const query = ask(q), hits = index.points.map((p, i) => query.measure(i, p)); return { hits: closest(hits, k), measured: query.measured, codes: 0, way: { looked: index.points.map((_, i) => i) } }; };
  return index;
}

/* v1: cells around centres */
function cells(points, count) {
  const centres = centresOf(points, count), index = { points: [], centres, cells: centres.map(() => []) };
  index.add = (p) => { const id = index.points.length; index.cells[nearest(centres, p)].push(id); index.points.push(p); return id; };
  index.search = (q, k, { open = 1 }) => { const query = ask(q), hits = [], opened = near(query, centres, open), looked = []; for (const c of opened) for (const id of index.cells[c]) { hits.push(query.measure(id, index.points[id])); looked.push(id); } return { hits: closest(hits, k), measured: query.measured, codes: 0, way: { opened, looked } }; };
  points.forEach(index.add); return index;
}

/* v2: a graph with floors (HNSW). how: { friends: 'closest' } links to the closest ones only */
function graph(m, width, seed, how) {
  const random = dice(seed), index = { points: [], links: [], start: null, m }, dist = (a, b) => distance(index.points[a], index.points[b]);
  const layer = () => Math.floor(-Math.log(1 - random()) / Math.log(m));
  function walk(query, from, ef, l, steps) {
    const seen = new Set([from.id]), open = [from]; let best = [from];
    while (open.length) {
      let at = 0; for (let i = 1; i < open.length; i++) if (open[i].dist < open[at].dist) at = i; const here = open[at]; open[at] = open.at(-1); open.pop();
      const full = best.length === ef; if (full && here.dist > best[ef - 1].dist) break; const looked = [];
      for (const next of index.links[here.id][l]) if (!seen.has(next)) { seen.add(next); const hit = query.measure(next, index.points[next]); open.push(hit); best.push(hit); looked.push(next); }
      steps?.push({ layer: l, at: here.id, looked }); best = closest(best, ef);
    }
    return best;
  }
  const choose = (list, max) => { const picked = []; list = list.slice(); while (picked.length < max && list.length) { const friend = list.shift().id; picked.push(friend); if (how.friends !== 'closest') list = list.filter((h) => dist(friend, h.id) > h.dist); } return picked; };
  const around1 = (id, l) => closest(index.links[id][l].map((to) => ({ id: to, dist: dist(id, to) })), 1e9);
  const link = (from, to, l) => { const max = l ? m : 2 * m, list = index.links[from][l]; list.push(to); if (list.length > max) index.links[from][l] = choose(around1(from, l), max); };
  index.add = (p) => {
    const id = index.points.length, top = layer(); index.points.push(p); index.links.push(Array.from({ length: top + 1 }, () => [])); if (index.start === null) { index.start = id; return id; }
    const query = ask(p), start = index.start, highest = index.links[start].length - 1; let here = query.measure(start, index.points[start]);
    for (let l = highest; l > top; l--) here = walk(query, here, 1, l)[0];
    for (let l = Math.min(top, highest); l >= 0; l--) { const list = walk(query, here, width, l); here = list[0]; for (const friend of choose(list, m)) { link(id, friend, l); link(friend, id, l); } }
    if (top > highest) index.start = id; return id;
  };
  index.search = (q, k, { ef = 16 }) => {
    const query = ask(q), steps = []; if (index.start === null) return { hits: [], measured: 0, codes: 0, way: { steps } }; let here = query.measure(index.start, index.points[index.start]);
    for (let l = index.links[index.start].length - 1; l > 0; l--) here = walk(query, here, 1, l, steps)[0];
    const hits = walk(query, here, Math.max(ef, k), 0, steps); return { hits: closest(hits, k), measured: query.measured, codes: 0, way: { start: index.start, steps } };
  };
  return index;
}

/* v3: codes in cells, whole vectors in a file (IVF-PQ). `file` is a list of vectors, `at` the place where the file stands now.
   how: { seek: false } writes wherever the file stands */
function codes(points, count, parts, wordCount, how) {
  const dim = points[0].length, size = dim / parts, words = Array.from({ length: parts }, (_, p) => centresOf(points.map((x) => x.slice(p * size, (p + 1) * size)), wordCount)), centres = centresOf(points, count);
  const index = { points: [], centres, words, cells: centres.map(() => []), codes: [], file: [] }; let at = 0;
  const pieces = (x) => words.map((_, p) => x.slice(p * size, (p + 1) * size)); index.code = (x) => pieces(x).map((piece, p) => nearest(words[p], piece));
  index.add = (p) => { const id = index.points.length; index.points.push(p); if (how.seek !== false) at = id; index.file[at++] = p; const code = index.code(p); index.codes.push(code); index.cells[nearest(centres, p)].push(id); return id; };
  const read = (id) => { const p = index.file[id]; if (!p) return null; at = id + 1; return p; };
  index.search = (q, k, { open = 1, again = 10 }) => {
    const table = pieces(q).map((piece, p) => words[p].map((w) => distance(piece, w))), query = ask(q), rough = [], opened = near(query, centres, open);
    for (const c of opened) for (const id of index.cells[c]) rough.push({ id, dist: index.codes[id].reduce((s, w, p) => f(s + table[p][w]), 0) });
    const looked = rough.map((h) => h.id), best = closest(rough, Math.max(again, k)), hits = []; let failed = false;
    for (const h of best) { const p = read(h.id); if (!p) { failed = true; break; } hits.push(query.measure(h.id, p)); }
    return { hits: failed ? [] : closest(hits, k), measured: query.measured, codes: looked.length, failed, way: { opened, looked, again: best.map((h) => h.id) } };
  };
  points.forEach(index.add); return index;
}

/* the sizes of this page: 12 cells, 6 links for a new point (12 on the ground floor), 2 parts with 8 words each */
export const CELLS = 12, LINKS = 6, WIDTH = 16, SEED = 25, WORDS = 8;
export function createIndex(version, points, how = {}) {
  if (version === 1) return cells(points, CELLS); if (version === 3) return codes(points, CELLS, 2, WORDS, how);
  const index = version ? graph(LINKS, WIDTH, SEED, how) : every(); points.forEach(index.add); return index;
}
