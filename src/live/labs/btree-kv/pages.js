/* The B+ tree of labs/btree-kv in the browser: the same pages, the same bytes, the same order of writes as the Rust code
   (page.rs, tree.rs, v0.rs to v3.rs). Nothing here knows about pictures. labs/btree-kv/tests/page.rs does the same work
   with the real code and compares the files, and it opens every file that a crash on the page leaves behind.

   A key is a room with two digits, a value is a name with three letters. So a line of the book has 9 bytes, and a page
   with four lines has 48. */

export const HEADER = 11, ROOT = 0, LINE = 9;
export const sizeFor = (lines) => HEADER + 1 + LINE * lines;

/* ---------- one page ---------- */
const TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let i = 0; i < 8; i++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
export function crc32(bytes) { let c = 0xFFFFFFFF; for (const b of bytes) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
const word = (n) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, n >>> 24], short = (n) => [n & 255, n >>> 8], letters = (s) => [...s].map((c) => c.charCodeAt(0));
const read4 = (b, i) => (b[i] | b[i + 1] << 8 | b[i + 2] << 16 | b[i + 3] << 24) >>> 0, read2 = (b, i) => b[i] | b[i + 1] << 8, text = (b) => String.fromCharCode(...b);

const page = (id, o) => ({ id, keys: [], values: [], next: 0, children: [], ...o });
export const isLeaf = (p) => !p.children.length;
const copy = (p) => ({ id: p.id, keys: [...p.keys], values: [...p.values], next: p.next, children: [...p.children] });
const entry = (p, i) => 2 + p.keys[i].length + (p.values[i] === undefined ? 4 : 2 + p.values[i].length);
export const sizeOf = (p) => p.keys.reduce((n, _, i) => n + entry(p, i), HEADER);
const upTo = (list, ok) => { let i = 0; while (i < list.length && ok(list[i])) i++; return i; };
const childFor = (p, key) => p.children[upTo(p.keys, (k) => k <= key)];
function put(p, key, value) { const i = upTo(p.keys, (k) => k < key); if (p.keys[i] === key) p.values[i] = value; else { p.keys.splice(i, 0, key); p.values.splice(i, 0, value); } }
function take(p, key) { const i = p.keys.indexOf(key); if (i < 0) return false; p.keys.splice(i, 1); p.values.splice(i, 1); return true; }
function middle(p) { const half = Math.floor((sizeOf(p) - HEADER) / 2); let bytes = 0, i = 0; while (bytes + entry(p, i) <= half) bytes += entry(p, i++); return i; }
/* how.link: false leaves out `self.next = new` */
function split(p, id, how) {
  const half = middle(p), right = page(id, { keys: p.keys.splice(half) }); if (!isLeaf(p)) { right.children = p.children.splice(half + 1); return [right.keys.shift(), right]; }
  right.values = p.values.splice(half); right.next = p.next; if (how.link !== false) p.next = id; return [right.keys[0], right];
}
function join(left, key, right) { if (!isLeaf(left)) left.keys.push(key); left.keys.push(...right.keys); left.values.push(...right.values); left.children.push(...right.children); left.next = right.next; return left; }

export function encode(p, size) {
  const rest = [isLeaf(p) ? 1 : 2, ...short(p.keys.length), ...word(isLeaf(p) ? p.next : p.children[0])]; p.keys.forEach((k, i) => rest.push(...short(k.length), ...letters(k), ...(isLeaf(p) ? [...short(p.values[i].length), ...letters(p.values[i])] : word(p.children[i + 1]))));
  const out = new Uint8Array(size); out.set(rest, 4); out.set(word(crc32(out.subarray(4))), 0); return out;
}
/* the page in these bytes, or null when the checksum does not fit */
export function decode(id, b) {
  if (crc32(b.subarray(4)) !== read4(b, 0)) return null; const leaf = b[4] === 1, n = read2(b, 5), link = read4(b, 7), p = page(id, leaf ? { next: link } : { children: [link] }); let at = HEADER;
  const word2 = () => { const l = read2(b, at), s = text(b.subarray(at + 2, at + 2 + l)); at += 2 + l; return s; };
  for (let i = 0; i < n; i++) { p.keys.push(word2()); if (leaf) p.values.push(word2()); else { p.children.push(read4(b, at)); at += 4; } } return p;
}
export const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');

/* ---------- the tree ----------
   Where a page can be: in `changed` (only the program has it), in `waiting` (the system has it, a power cut can take it),
   on the `disk`. `log` is the log on the disk, `logNow` the log as the program sees it.
   how: what a mission changed: { link: false }, { sync: false } leaves out the second wait of v2 */
const NONE = new Uint8Array(0);
export function createTree({ version = 0, size = 48, how = {} } = {}) {
  const t = { version, size, how, mem: [], disk: [], waiting: [], log: NONE, logNow: NONE, count: 0, free: [], changed: [], work: null };
  const wrong = (what) => { throw Object.assign(new Error(what), { damage: true }); };
  const newest = (id) => (version ? t.waiting.findLast((w) => w.id === id) || t.disk[id] : t.mem[id] && { page: t.mem[id] });
  /* v1.rs read(). A page that is torn at the end of the file, or was never written there, is not in the file */
  t.read = (id) => { const w = newest(id); if (!w || (w.bytes && w.bytes.length < size)) { if (version && id < t.count - 1 && id < fileLength() - 1) wrong(`page ${id} is damaged`); wrong(`page ${id} is not in the file`); } return w.page || wrong(`page ${id} is damaged`); };
  const fileLength = () => Math.max(t.disk.length, ...t.waiting.map((w) => w.id + 1));
  /* for the picture: also what is changed and not written yet. null: nothing there, or damaged */
  t.look = (id) => t.changed.find((p) => p.id === id) || newest(id)?.page || null;
  /* is the newest state of this page on the disk? */
  t.saved = (id) => version > 0 && !t.changed.some((p) => p.id === id && !p.landed) && !t.waiting.some((w) => w.id === id) && !!t.disk[id];
  const fresh = () => { if (version === 3 && t.free.length) return t.free.pop(); return t.count++; };

  t.find = (key) => { const way = [t.read(ROOT)]; while (!isLeaf(way.at(-1))) { if (way.length > 9) wrong('the pages lead in a circle'); way.push(t.read(childFor(way.at(-1), key))); } return way; };
  t.get = (key) => { const p = t.find(key).at(-1), i = p.keys.indexOf(key); return i < 0 ? null : p.values[i]; };
  /* what a search gets, when some pages are missing: null as well */
  t.has = (key) => { try { return t.get(key) !== null; } catch { return false; } };
  /* tree.rs range(): down once, then from leaf to leaf. { records, pages, error } */
  t.range = (from, to) => {
    const out = { records: [], pages: [], error: null, way: [] }; try { out.way = t.find(from); let p = out.way.at(-1); for (;;) { if (out.pages.length > t.count) wrong('the pages lead in a circle'); out.pages.push(p.id); for (let i = 0; i < p.keys.length; i++) { if (p.keys[i] > to) return out; if (p.keys[i] >= from) out.records.push([p.keys[i], p.values[i]]); } if (!p.next) return out; p = t.read(p.next); } } catch (e) { if (!e.damage) throw e; out.error = e.message; } return out;
  };

  /* insert: which pages change, in the order they are written. `stages` is what the loop does, for the picture */
  t.insert = (key, value) => {
    const above = t.find(key).map(copy), out = { kind: 'in', key, value, way: above.map((p) => p.id), changed: [], stages: [], free: [] }; let p = above.pop(); put(p, key, value);
    const stage = (name, more, ...pages) => out.stages.push({ name, pages: new Map([...out.changed, ...pages].map((q) => [q.id, copy(q)])), ...more }); stage(sizeOf(p) > size ? 'full' : 'put', { at: p.id }, p);
    while (sizeOf(p) > size) {
      let up = above.pop(); const was = p.id, top = !up; if (top) { p.id = fresh(); up = page(ROOT, { children: [p.id] }); }
      const id = fresh(), [key2, right] = split(p, id, how); stage('crack', { at: was, left: p.id, right: id, up: key2, top }, p, right, ...(top ? [] : [up]));
      const i = upTo(up.keys, (k) => k < key2); up.keys.splice(i, 0, key2); up.children.splice(i + 1, 0, id); out.changed.push(p, right); p = up; stage(sizeOf(p) > size ? 'full' : 'up', { at: p.id, up: key2, top }, p);
    }
    out.changed.push(p); return out;
  };

  /* delete. Up to v2 the page stays, v3 joins it with a neighbour. null: nobody has this key */
  t.remove = (key) => {
    const above = t.find(key).map(copy), out = { kind: 'out', key, way: above.map((p) => p.id), changed: [], stages: [], free: [] }; let p = above.pop(); if (!take(p, key)) return null;
    const stage = (name, more, ...pages) => out.stages.push({ name, pages: new Map([...out.changed, ...pages].map((q) => [q.id, copy(q)])), ...more }); stage('gone', { at: p.id }, p);
    while (version === 3 && sizeOf(p) < Math.floor(size / 2)) { const up = above.pop(), both = up && neighbour(p, up); if (!both) break; const [q, i] = both, down = up.keys.splice(i, 1)[0], gone = up.children.splice(i + 1, 1)[0]; out.free.push(gone); out.changed.push(q); p = up; stage('join', { at: q.id, gone, down }, p); }
    if (p.children.length === 1 && p.id === ROOT) { p = out.changed.pop(); out.free.push(p.id); const was = p.id; p.id = ROOT; stage('low', { at: ROOT, gone: was }, p); }
    out.changed.push(p); return out;
  };
  function neighbour(p, up) {
    const here = up.children.indexOf(p.id); if (here > 0) { const both = join(copy(t.read(up.children[here - 1])), up.keys[here - 1], p); if (sizeOf(both) <= size) return [both, here - 1]; }
    if (here < up.keys.length) { const both = join(copy(p), up.keys[here], t.read(up.children[here + 1])); if (sizeOf(both) <= size) return [both, here]; } return null;
  }

  /* ---------- commit, one step after the other ---------- */
  /* the pages of a change are ready in the memory of the program. In v0 that is all */
  t.begin = (work) => { t.work = work; if (!version) { for (const p of work.changed) t.mem[p.id] = p; t.work = null; return; } t.changed = work.changed; };
  /* v2: all of them in one packet. Then the packet is on the disk */
  t.pack = () => { const all = t.changed.flatMap((p) => [...word(p.id), ...encode(p, size)]), rest = [...word(t.changed.length), ...all]; t.logNow = Uint8Array.from([...word(crc32(rest)), ...rest]); };
  t.logLands = () => { t.log = t.logNow; };
  /* the pages go to the system, and then one after the other to the disk. land() gives the number of the page */
  t.hand = () => { for (const p of t.changed) t.waiting.push({ id: p.id, page: p, bytes: encode(p, size) }); };
  t.land = () => { const w = t.waiting.shift(); if (!w) return null; t.disk[w.id] = { bytes: w.bytes, page: w.page }; const p = t.changed.find((q) => q.id === w.id); if (p) p.landed = true; return w.id; };
  /* v2: the log is not needed any more. The disk may hear about it later */
  t.empty = () => { t.logNow = NONE; };
  t.done = () => { for (const p of t.changed) delete p.landed; t.free.push(...(t.work?.free || [])); t.changed = []; t.work = null; };
  /* all of it at once */
  t.commit = (work) => { if (!work) return t; t.begin(work); if (!version) return t; if (version > 1) { t.pack(); t.logLands(); } t.hand(); if (version < 2 || how.sync !== false) while (t.land() !== null); if (version > 1) t.empty(); t.done(); return t; };

  /* ---------- crashes ---------- */
  /* the program is gone, the system still has everything it was given */
  t.kill = () => { t.mem = []; t.changed = []; t.work = null; t.free = []; };
  /* no power. arrived(w, i): how many bytes of a waiting page got to the disk. log: the same for a packet on its way, emptied: did the disk hear that the log is empty */
  t.cut = ({ arrived = () => 0, log = 0, emptied = true } = {}) => {
    t.waiting.forEach((w, i) => { const n = Math.min(size, arrived(w, i)), old = t.disk[w.id]?.bytes || NONE; if (!n) return; if (n === size) { t.disk[w.id] = { bytes: w.bytes, page: w.page }; return; } const bytes = new Uint8Array(Math.max(n, old.length)); bytes.set(old); bytes.set(w.bytes.subarray(0, n)); t.disk[w.id] = { bytes, page: bytes.length < size ? null : decode(w.id, bytes) }; });
    if (t.logNow !== t.log) { const old = emptied ? NONE : t.log, n = Math.min(log, t.logNow.length), bytes = new Uint8Array(Math.max(n, old.length)); bytes.set(old); bytes.set(t.logNow.subarray(0, n)); t.log = bytes; } t.logNow = t.log; t.waiting = []; t.kill();
  };
  /* the pages of a log, if all of them are there. v2.rs whole() */
  const whole = (b) => { if (b.length < 8) return null; const n = read4(b, 4), end = n * (4 + size) + 8; if (b.length < end || crc32(b.subarray(4, end)) !== read4(b, 0)) return null; return Array.from({ length: n }, (_, i) => { const at = 8 + i * (4 + size); return { id: read4(b, at), bytes: b.slice(at + 4, at + 4 + size) }; }); };
  t.packet = () => whole(t.logNow);

  /* a new start: { error, again: pages written once more from the log, torn: the log was not whole, free } */
  t.open = () => {
    const out = { error: null, again: [], torn: false, free: 0 }; t.changed = []; t.work = null; t.free = []; t.mem = []; if (!version) { t.count = 0; plant(); return out; }
    if (version > 1) { const l = whole(t.logNow); out.torn = !l && t.logNow.length > 0; if (l) { t.log = t.logNow; for (const w of l) { t.waiting.push({ ...w, page: decode(w.id, w.bytes) }); out.again.push(w.id); } while (t.land() !== null); t.logNow = NONE; } }
    t.count = fileLength(); try { if (!t.count) plant(); else t.read(ROOT); if (version === 3) { const c = t.check(); if (c.error) wrong(c.error); for (let id = t.count - 1; id >= 0; id--) if (!c.used.has(id)) t.free.push(id); out.free = t.free.length; } } catch (e) { if (!e.damage) throw e; out.error = e.message; } return out;
  };
  const plant = () => t.commit({ changed: [page(fresh())], free: [] });

  /* check.rs: is the tree whole? { height, used, records, error }. It goes on after an error, so that the picture has the rest */
  t.check = () => {
    const out = { height: 0, used: new Set(), records: [], leaves: [], error: null }, bad = (s) => { out.error ||= s; };
    const visit = (id, level, from, to) => {
      if (out.used.has(id)) return bad(`two ways lead to page ${id}`); out.used.add(id); let p; try { p = t.read(id); } catch (e) { if (!e.damage) throw e; return bad(e.message); }
      if (!p.keys.every((k, i) => (!i || p.keys[i - 1] < k) && (from === null || k >= from) && (to === null || k < to))) bad(`page ${id} has a key in the wrong place`);
      if (isLeaf(p)) { if (out.height && out.height !== level) bad(`leaf ${id} is not on the level of the others`); out.height = level; out.leaves.push([id, p.next]); p.keys.forEach((k, i) => out.records.push([k, p.values[i]])); }
      p.children.forEach((c, i) => visit(c, level + 1, i ? p.keys[i - 1] : from, p.keys[i] ?? to));
    }; visit(ROOT, 1, null, null); if (!out.error) out.leaves.forEach(([id, next], i) => { const after = out.leaves[i + 1]?.[0] ?? ROOT; if (next !== after) bad(`leaf ${id} says that page ${next} comes next, not ${after}`); }); return out;
  };

  /* the same tree a second time, for the question: what if the power failed now? */
  t.twin = () => { const o = createTree({ version, size, how }); Object.assign(o, { mem: [...t.mem], disk: [...t.disk], waiting: [...t.waiting], log: t.log, logNow: t.logNow, count: t.count, free: [...t.free], changed: [...t.changed] }); return o; };
  /* the keys that a power cut right now could not take */
  t.safe = (keys) => { if (!version) return new Set(); const o = t.twin(); o.cut(); o.open(); return new Set(keys.filter((k) => o.has(k))); };
  /* the bytes of the file on the disk. A place that was never written is full of zeros */
  t.file = () => { const n = t.disk.length; if (!n) return NONE; const out = new Uint8Array((n - 1) * size + t.disk[n - 1].bytes.length); t.disk.forEach((d, id) => out.set(d.bytes, id * size)); return out; };
  t.open(); return t;
}
