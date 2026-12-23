/* The document database in small, with the rules of the lab's Rust code (labs/document-db/src): documents with their own
   fields, typed bytes, one file of records that only grows, indexes as lists of numbers, and the choice of a list.
   No pictures. check.mjs writes down what this does, and labs/document-db/tests/page.rs asks the real code the same.

   how.keep   a change does not take the old entry out of the list (mission 1)
   how.nocut  after a restart the end of the file is not cut back (mission 2) */

export const CITIES = ['Cairo', 'Delhi', 'Lima', 'Oslo', 'Paris', 'Quito', 'Rome', 'Seoul'];
const OTHERS = CITIES.filter((c) => c !== 'Lima');
const NAMES = ['Omar', 'Lena', 'Kofi', 'Ines', 'Ravi', 'Zoe', 'Hugo', 'Sara', 'Theo', 'Maya', 'Ivan', 'Nora', 'Luis', 'Aiko', 'Femi', 'Greta', 'Tariq', 'Pia', 'Mateo', 'Yara', 'Noor', 'Emil', 'Dina', 'Kai', 'Rosa', 'Amir', 'Lucia', 'Arun', 'Elsa', 'Juno'];
const SPECIAL = { 1: 'Ana', 2: 'Ben', 388: 'Jonas', 731: 'Mira', 1000: 'Cleo', 1001: 'Eva' };
export const HOBBIES = ['chess', 'bikes', 'bread', 'jazz', 'maps', 'kites'];

const hash = (i, salt = 0) => { let t = Math.imul(i + 1 + salt * 7919, 0x6d2b79f5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return (t ^ (t >>> 14)) >>> 0; };
const order = (salt) => Array.from({ length: 1000 }, (_, k) => k + 1).sort((a, b) => hash(a, salt) - hash(b, salt) || a - b);

/* who is active: exactly half of the 1,000 */
const ACTIVE = new Set([1, 388, 1000]); for (const id of order(1)) if (ACTIVE.size < 500 && id !== 731) ACTIVE.add(id);
/* who lives in Lima, in the order in which the dial adds them */
const LIMA = [1, 388, 731, ...order(2).filter((id) => ![1, 388, 731, 2, 1000].includes(id)), 2, 1000];

/* 0 name, city, active · 1 and age · 2 and phone · 3 and hobbies · 4 and pet */
export const shape = (doc) => ('pet' in doc ? 4 : 'age' in doc ? 1 : 'phone' in doc ? 2 : 'hobbies' in doc ? 3 : 0);

/* one member of Nia's club. `share` of them live in Lima */
export function member(id, share = 3, inLima = new Set(LIMA.slice(0, share))) {
  const doc = { _id: id, name: SPECIAL[id] || NAMES[hash(id, 3) % NAMES.length], city: inLima.has(id) ? 'Lima' : OTHERS[hash(id, 4) % OTHERS.length], active: ACTIVE.has(id) };
  const kind = id === 1 || id === 388 ? 0 : id === 2 ? 2 : id === 1000 ? 4 : id === 1001 ? 1 : hash(id, 5) % 4;
  if (id === 1000) Object.assign(doc, { city: inLima.has(id) ? 'Lima' : 'Oslo', pet: 'cat' });
  if (kind === 1) doc.age = 18 + (hash(id, 6) % 50);
  if (kind === 2) doc.phone = `555 ${String(hash(id, 7) % 10000).padStart(4, '0')}`;
  if (kind === 3) doc.hobbies = [HOBBIES[hash(id, 8) % HOBBIES.length]];
  return doc;
}
export function club(n = 1000, share = 3) { const lima = new Set(LIMA.slice(0, share)); return Array.from({ length: n }, (_, k) => member(k + 1, share, lima)); }

/* ---------- a document as bytes (bytes.rs) ---------- */
export const fieldsOf = (doc) => Object.keys(doc).sort();
export const KIND = { text: 1, number: 2, decimal: 3, 'yes/no': 4, nothing: 5, list: 6, object: 7 };
export const kindOf = (v) => (typeof v === 'string' ? 'text' : typeof v === 'boolean' ? 'yes/no' : v === null ? 'nothing' : Array.isArray(v) ? 'list' : typeof v === 'number' ? (Number.isInteger(v) ? 'number' : 'decimal') : 'object');
const utf = new TextEncoder();
const four = (n) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
const eight = (v, whole) => { const b = new DataView(new ArrayBuffer(8)); if (whole) b.setBigInt64(0, BigInt(v), true); else b.setFloat64(0, v, true); return [...new Uint8Array(b.buffer)]; };
const text = (s) => { const b = utf.encode(s); return [...four(b.length), ...b]; };
export function encodeValue(v) {
  const kind = kindOf(v), head = KIND[kind];
  if (kind === 'text') return [head, ...text(v)];
  if (kind === 'number' || kind === 'decimal') return [head, ...eight(v, kind === 'number')];
  if (kind === 'yes/no') return [head, v ? 1 : 0];
  if (kind === 'nothing') return [head];
  if (kind === 'list') return [head, ...four(v.length), ...v.flatMap(encodeValue)];
  const names = fieldsOf(v); return [head, ...four(names.length), ...names.flatMap((n) => [...text(n), ...encodeValue(v[n])])];
}
export const encode = (doc) => encodeValue(doc);
/* a record in the file: its length, its checksum, the document */
export const recordBytes = (doc) => 8 + encode(doc).length;

/* ---------- the store: v0 memory, v1 a file, v2 and an index, v3 the shortest list ---------- */
export function createStore(version, how = {}) {
  const memory = new Map(), places = new Map(), indexes = new Map(), sizes = new WeakMap();
  let chunks = [], names = [], dead = false;
  const length = (doc) => { let n = sizes.get(doc); if (n === undefined) sizes.set(doc, (n = recordBytes(doc))); return n; };
  const ids = () => [...(version ? places : memory).keys()].sort((a, b) => a - b);
  const get = (id) => (version ? places.get(id) : memory.get(id));
  const add = (field, value, id) => { const lists = indexes.get(field); if (!lists.has(value)) lists.set(value, new Set()); lists.get(value).add(id); };

  function append(doc) {
    chunks.push({ doc, len: length(doc), have: length(doc) });
    places.set(doc._id, doc);
  }
  /* reads the file from the front, like Collection::open and record_at */
  function open() {
    places.clear(); dead = false; const all = chunks.reduce((s, c) => s + c.have, 0); let at = 0, i = 0;
    for (; i < chunks.length; i++) {
      const c = chunks[i];
      if (all - at < 8 || all - at < c.len) break;                  /* it ends too early: the last write did not get through */
      if (c.have < c.len) { if (at + c.len === all) break; dead = true; places.clear(); return; } /* damaged in the middle */
      places.set(c.doc._id, c.doc); at += c.len;
    }
    if (!how.nocut) chunks.length = i;                                 /* the torn end is cut off */
  }
  function build(field) { indexes.set(field, new Map()); for (const id of ids()) { const doc = get(id); if (field in doc) add(field, doc[field], id); } }

  const store = {
    version,
    /* stores a document under its _id. Gives the fields whose lists were written */
    save(doc) {
      if (!version) { memory.set(doc._id, doc); return []; }
      const old = get(doc._id) || {}, written = [];
      append(doc);
      for (const [field] of indexes) {
        if (field in old && !how.keep) indexes.get(field).get(old[field])?.delete(doc._id);
        if (field in doc) add(field, doc[field], doc._id);
        if (field in old || field in doc) written.push(field);
      }
      return written.sort();
    },
    get,
    /* by number: the store knows where it is, so nothing else is read */
    fetch(id) { const read = get(id) ? [id] : []; return { read, found: read, index: null }; },
    createIndex(field) { if (version < 2 || indexes.has(field)) return; build(field); names.push(field); },
    dropIndex(field) { indexes.delete(field); names = names.filter((n) => n !== field); },
    list(field, value) { return [...(indexes.get(field)?.get(value) || [])].sort((a, b) => a - b); },
    values(field) { return [...(indexes.get(field) || [])].filter(([, s]) => s.size).map(([v, s]) => [v, s.size]).sort((a, b) => (a[0] < b[0] ? -1 : 1)); },
    get indexed() { return [...indexes.keys()].sort(); },
    /* which list v2 or v3 would take, or null */
    choose(filter) {
      let best = null, shortest = Infinity;
      for (const field of fieldsOf(filter)) {
        if (!indexes.has(field)) continue;
        if (version === 2) return field;
        const n = indexes.get(field).get(filter[field])?.size || 0;
        if (n < shortest) { shortest = n; best = field; }
      }
      return best;
    },
    /* { read: the numbers in the order they are read, found: those that fit, index } */
    find(filter) {
      const index = version > 1 ? store.choose(filter) : null, read = index ? store.list(index, filter[index]) : ids(), found = [];
      const rest = fieldsOf(filter).filter((f) => f !== index);
      for (const id of read) { const doc = get(id); if (rest.every((f) => doc[f] === filter[f])) found.push(id); }
      return { read, found, index };
    },
    /* the power goes in the middle of a save: only the front of the record is written */
    tear(doc, part = .5) { if (version) { const len = length(doc); chunks.push({ doc, len, have: Math.max(8, Math.floor(len * part)) }); } },
    restart() {
      memory.clear(); indexes.clear(); places.clear();
      if (!version) return;
      open();
      for (const field of names) build(field);
    },
    get dead() { return dead; },
    get size() { return version ? places.size : memory.size; },
    ids,
    nextId() { const all = ids(); return (all.length ? all[all.length - 1] : 0) + 1; },
    /* a fast start: the club as it is */
    fill(docs) { for (const doc of docs) { if (version) append(doc); else memory.set(doc._id, doc); } },
  };
  return store;
}
