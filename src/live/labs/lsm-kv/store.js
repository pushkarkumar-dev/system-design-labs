/* The store of labs/lsm-kv in the browser: the same rules, the same hash and the same filter bits as the Rust code.
   Nothing here knows about pictures. labs/lsm-kv/tests/page.rs lets the real code do what the page did, and compares
   every answer, every file name and how many files were opened. */

const PLACES = 7, BLOCK = 16;                           // as in filter.rs and table.rs
const mul = Math.imul, bytes = (s) => new TextEncoder().encode(s);

/* lib.rs, hash() */
export function hash(text, seed) {
  let h = 0x811c9dc5 ^ mul(seed, 0x9e3779b9); for (const b of bytes(text)) h = mul(h ^ b, 0x01000193);
  h = mul(h ^ (h >>> 16), 0x85ebca6b); h = mul(h ^ (h >>> 13), 0xc2b2ae35); return (h ^ (h >>> 16)) >>> 0;
}
/* filter.rs: whole bytes, and seven places for every key. Without bits, nobody knows */
export function createFilter(keys, bitsPerKey) {
  const size = Math.ceil(Math.max(1, keys.length) * bitsPerKey / 8) * 8, bits = new Uint8Array(size), places = (key) => (size ? Array.from({ length: PLACES }, (_, seed) => hash(key, seed) % size) : []);
  for (const key of keys) for (const p of places(key)) bits[p] = 1; return { size, bits, places, mayContain: (key) => places(key).every((p) => bits[p]) };
}

/* One store. A record is { id, key, value }, and value null is a tombstone. files: the newest first, { k, first, last, records, filter }.
   how: { version 0..3, keys: a full memtable, mergeAt: files that start a merge, bits: for each key,
          tidy: true drops tombstones in every merge, trust: true takes a "maybe" of the filter for a yes } */
export function createStore({ version = 1, keys = 4, mergeAt = 4, bits = 10, tidy = false, trust = false } = {}) {
  const store = { version, keys, mergeAt, bits, log: [], memtable: new Map(), files: [], written: 0, saved: 0, ids: 0 };
  const sorted = (list) => [...list].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const table = (first, last, list) => { const records = sorted(list); return { k: `${first}-${last}`, first, last, records, filter: createFilter(records.map((r) => r.key), version > 1 ? store.bits : 0) }; };
  store.size = (f) => f.last - f.first + 1; store.sorted = () => sorted(store.memtable.values());

  /* write(): first the log, then the memtable */
  store.append = (key, value, id = store.ids++) => { const r = { id, key, value }; store.log.push(r); return r; };
  store.insert = (r) => { if (version) store.memtable.set(r.key, r); return r; };
  store.full = () => version > 0 && store.memtable.size >= store.keys;

  /* flush(): the memtable becomes a file, and only then the log is emptied */
  store.save = () => { const n = (store.files[0]?.last ?? 0) + 1, f = table(n, n, store.memtable.values()); store.files.unshift(f); store.written += f.records.length; store.saved += f.records.length; store.memtable = new Map(); return f; };
  store.clear = () => { store.log = []; };

  /* how many of the newest files are merged now, 0 for none */
  store.due = () => { if (version < 2 || !store.files.length) return 0; const n = version === 2 ? store.files.length : store.same(); return n >= Math.max(2, store.mergeAt) ? n : 0; };
  store.same = () => { const size = store.size(store.files[0]); let n = 0; while (n < store.files.length && store.size(store.files[n]) <= size) n++; return n; };
  /* what a merge of the newest `count` files gives: the new file, and the records that are not in it */
  store.plan = (count) => {
    const group = store.files.slice(0, count), top = new Map(); for (const f of [...group].reverse()) for (const r of f.records) top.set(r.key, r);
    const all = count === store.files.length || tidy, stay = [...top.values()].filter((r) => !(all && r.value === null)), kept = new Set(stay);
    return { count, group, file: table(group.at(-1).first, group[0].last, stay), gone: group.flatMap((f) => f.records).filter((r) => !kept.has(r)), last: count === store.files.length };
  };
  store.merge = (plan = store.plan(store.due())) => { store.files.splice(0, plan.count, plan.file); store.written += plan.file.records.length; return plan; };

  /* one put or delete, all the way, as the Rust code does it */
  store.write = (key, value) => { const r = store.insert(store.append(key, value)); if (store.full()) { store.save(); store.clear(); while (store.due()) store.merge(); } return r; };

  /* get(): { value, r, opened, read, path }. The path says what happened on the way down: the memtable, then every file */
  store.get = (key) => {
    const out = { value: null, r: null, opened: 0, read: 0, path: [] }, found = (r) => { out.r = r; out.value = r.value; return out; };
    if (!version) { out.opened = 1; out.read = store.log.length; const r = store.log.findLast((x) => x.key === key); return r ? found(r) : out; }
    const m = store.memtable.get(key); out.path.push({ at: 'memtable', hit: m || null }); if (m) return found(m);
    for (const f of store.files) {
      const maybe = !f.filter.size || f.filter.mayContain(key); if (!maybe) { out.path.push({ at: f.k, maybe, hit: null }); continue; }
      const blocks = Math.ceil(f.records.length / BLOCK); let b = 0; while (b + 1 < blocks && f.records[(b + 1) * BLOCK].key <= key) b++;
      const hit = f.records.find((r) => r.key === key) || null; out.opened++; out.read += Math.min(BLOCK, f.records.length - b * BLOCK); out.path.push({ at: f.k, maybe, open: true, hit }); if (hit) return found(hit); if (trust) return out;
    }
    return out;
  };

  /* a killed program: the memtable is gone. The next start throws leftovers away and reads the log */
  store.kill = () => { store.memtable = new Map(); };
  store.open = () => {
    const l = []; for (const f of [...store.files].sort((a, b) => b.last - a.last || a.first - b.first)) if (!l.length || l.at(-1).first > f.first) l.push(f); store.files = l;
    store.memtable = new Map(); if (version) for (const r of store.log) store.memtable.set(r.key, r); return store;
  };
  return store;
}
