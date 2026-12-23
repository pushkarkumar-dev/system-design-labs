/* The database in small, with the same rules as the lab's Rust code. No pictures.
   A table of 1,000 products; a query in v0 (everything at once), v1 (one row at a time) and v2 (an index on id); and two
   tables with an index on the order number for v3 (notes that take a change back). check.mjs writes what comes out here
   into a file, and labs/mini-sql-db/tests/page.rs asks the real database the same. */

export const CITIES = ['Oslo', 'Rome', 'Lima', 'Cairo', 'Pune', 'Kyiv'];
export const N = 1000;

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/* 1,000 products. A product's number is its place. 100 of them are from Rome, the first five at these places */
export const FIRST_ROME = [3, 12, 21, 30, 43];
export const PRODUCTS = (() => {
  const random = dice(1005), rome = new Set(FIRST_ROME), others = CITIES.filter((c) => c !== 'Rome');
  while (rome.size < 100) rome.add(44 + Math.floor(random() * (N - 43)));
  return Array.from({ length: N }, (_, i) => ({ id: i + 1, city: rome.has(i + 1) ? 'Rome' : i === 0 ? 'Lima' : others[Math.floor(random() * others.length)], price: 2 + Math.floor(random() * 98) }));
})();

/* ---------- the part after WHERE ---------- */
const COLUMNS = ['id', 'city', 'price'];
const WORD = /\s*(<>|!=|<=|>=|=|<|>|\(|\)|'[^']*'|\d+|[A-Za-z_]+)/y;
const HINT = 'Try price < 20 AND city = \'Oslo\'.';

/* gives { where } or { error }. A small part of what the real parser reads: id, city, price, comparisons, AND, OR, NOT, brackets */
export function parseWhere(text) {
  const words = []; WORD.lastIndex = 0; let at = 0;
  const src = String(text).trim(); if (!src) return { error: `There is nothing after WHERE. ${HINT}` };
  while (at < src.length) { WORD.lastIndex = at; const m = WORD.exec(src); if (!m) return { error: `I can't read "${src.slice(at).trim().slice(0, 8)}". ${HINT}` }; words.push(m[1]); at = WORD.lastIndex; }
  let i = 0; const is = (w) => words[i]?.toLowerCase() === w && ++i > 0;
  const bad = (what) => { throw new Error(what); };
  const value = () => { const w = words[i++]; if (w === undefined) bad(`Something is missing at the end. ${HINT}`); if (/^\d+$/.test(w)) return { value: Number(w) }; if (w.startsWith('\'')) return { value: w.slice(1, -1) }; if (COLUMNS.includes(w.toLowerCase())) return { column: w.toLowerCase() }; return bad(`There is no column "${w.slice(0, 10)}". The columns are id, city and price.`); };
  const one = () => {
    if (is('not')) return { not: one() };
    if (is('(')) { const inside = any(); if (!is(')')) bad(`A bracket is not closed. ${HINT}`); return inside; }
    const a = value(), op = words[i++]; if (!['=', '<>', '!=', '<', '<=', '>', '>='].includes(op)) bad(`A comparison like = or < is missing. ${HINT}`);
    const b = value(), kind = (x) => (x.column ? (x.column === 'city' ? 'word' : 'number') : typeof x.value === 'string' ? 'word' : 'number');
    if (kind(a) !== kind(b)) bad('id and price are numbers, city is a word in quotes, like \'Oslo\'.');
    return { op: op === '!=' ? '<>' : op, a, b };
  };
  const all = () => { let left = one(); while (is('and')) left = { and: [left, one()] }; return left; };
  const any = () => { let left = all(); while (is('or')) left = { or: [left, all()] }; return left; };
  try { const where = any(); return i < words.length ? { error: `I can't read "${words[i].slice(0, 8)}" there. ${HINT}` } : { where }; } catch (e) { return { error: e.message }; }
}

const OPS = { '=': (a, b) => a === b, '<>': (a, b) => a !== b, '<': (a, b) => a < b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '>=': (a, b) => a >= b };
export function fits(where, row) {
  if (!where) return true;
  if (where.not) return !fits(where.not, row);
  if (where.and) return fits(where.and[0], row) && fits(where.and[1], row);
  if (where.or) return fits(where.or[0], row) || fits(where.or[1], row);
  const get = (x) => (x.column ? row[x.column] : x.value);
  return OPS[where.op](get(where.a), get(where.b));
}

/* the part `id = number` that the index can answer: the condition itself, or one side of an AND */
export function byId(where) {
  if (!where) return null;
  if (where.and) return byId(where.and[0]) ?? byId(where.and[1]);
  if (where.op !== '=') return null;
  const [column, value] = where.a.column ? [where.a, where.b] : [where.b, where.a];
  return column.column === 'id' && value.value !== undefined ? value.value : null;
}

/* ---------- one query ----------
   q: { where, sort, limit (null: all), index }. Places are 0 to 999.
   order: the places read, in order. match: those that pass the filter. answer: the places given, in order.
   how.early (the first mission): a second Limit sits right on the Scan */
export function run(version, q, how = {}) {
  const limit = q.limit ?? Infinity, all = Array.from({ length: N }, (_, i) => i);
  const look = version >= 2 && q.index !== false ? byId(q.where) : null;
  let order = look === null ? all : look >= 1 && look <= N ? [look - 1] : [];
  if (how.early && version >= 1) order = order.slice(0, limit);
  let match = order.filter((p) => fits(q.where, PRODUCTS[p]));
  /* one row at a time: nothing is read after the last row that was wanted. A Sort asks for everything first */
  if (version >= 1 && !q.sort && match.length >= limit) { match = match.slice(0, limit); if (!how.early) order = order.slice(0, order.indexOf(match[limit - 1]) + 1); }
  const sorted = q.sort ? [...match].sort((a, b) => PRODUCTS[a].price - PRODUCTS[b].price) : match;
  const answer = sorted.slice(0, limit === Infinity ? sorted.length : limit);
  return { read: order.length, order, match, answer, look };
}

/* ---------- two tables that belong together (v3) ----------
   orders have an index on their number: number → the places of the rows. how.forget === false (the second mission):
   taking a change back does not take the entry out of the index again */
export function createShop({ version = 3, how = {} } = {}) {
  const orders = [], payments = [], index = [];
  let notes = null;
  const shop = {
    orders, payments, index,
    get notes() { return notes; },
    begin() { if (version === 3) notes = []; },
    order(id, who) { if (notes) notes.push({ table: 'orders', rows: orders.length }); index.push({ id, place: orders.length, k: `i${id}-${index.length}-${who}` }); orders.push({ id, who, k: `o${id}-${who}-${index.length}` }); },
    /* a payment with a word where the amount belongs is refused. The statement before it has happened already */
    pay(id, amount) { if (typeof amount !== 'number') { shop.rollback(); return false; } if (notes) notes.push({ table: 'payments', rows: payments.length }); payments.push({ id, amount, k: `p${id}-${payments.length}` }); return true; },
    commit() { notes = null; },
    /* the newest note first */
    rollback() {
      if (!notes) return;
      while (notes.length) shop.back();
      notes = null;
    },
    back() {
      const note = notes.pop(); if (!note) return;
      const list = note.table === 'orders' ? orders : payments;
      while (list.length > note.rows) { list.pop(); if (note.table === 'orders' && how.forget !== false) index.splice(index.findLastIndex((e) => e.place === list.length), 1); }
    },
    /* SELECT … FROM orders WHERE id = … goes through the index. An entry that leads to no row stops the program */
    ask(id) {
      const places = index.filter((e) => e.id === id).map((e) => e.place);
      if (places.some((p) => p >= orders.length)) return { dead: true, rows: [], read: places.length };
      return { dead: false, rows: places.map((p) => orders[p]).filter((r) => r.id === id), read: places.length };
    },
  };
  return shop;
}
