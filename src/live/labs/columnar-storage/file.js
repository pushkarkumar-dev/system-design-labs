/* The four files of the lab in small: how many bytes each block takes and which of them a question reads. The rules are
   those of labs/columnar-storage (blocks.rs, file.rs, v0.rs to v3.rs), and tests/page.rs checks the numbers against the
   real code. No bytes are written here, only counted. The orders are made up, the same ones as in sample.rs. */
export const CITIES = ['Berlin', 'Lima', 'Oslo', 'Paris', 'Wellington'];
export const ROWS = 4000, GROUP = 1000, LATE = 1041;
export const COLS = ['id', 'day', 'city', 'amount'];
export const TEXT = { city: true };

export const orders = (n = ROWS) => Array.from({ length: n }, (_, i) => ({ id: i + 1, day: Math.floor(i / 500) + 1, city: CITIES[(i * 7919) % 101 % 5], amount: (i * 7919) % 9999 + 1 }));
export const shuffled = (rows) => rows.map((_, k) => rows[(k * 7919) % rows.length]);
/* one order of day 3 reaches the shop after all the others */
export const late = (rows, id = LATE) => { const out = rows.filter((r) => r.id !== id); out.push(rows.find((r) => r.id === id)); return out; };

let base = null; const made = {};
export const table = (name = 'sorted') => (made[name] ??= name === 'sorted' ? (base ??= orders()) : name === 'shuffled' ? shuffled(table()) : late(table()));

export const QUESTIONS = {
  sum: { cols: ['amount'], where: [] },
  day3: { cols: ['amount'], where: [['day', 3]] },
  order17: { cols: ['id', 'day', 'city', 'amount'], where: [['id', 17]] },
};

/* ---------- one block: the values of one column ---------- */
const size = (col, v) => (TEXT[col] ? 4 + v.length : 8);
const sizes = (col, list) => (TEXT[col] ? list.reduce((n, v) => n + 4 + v.length, 0) : 8 * list.length);
export const bitsFor = (words) => (words <= 1 ? 0 : (words - 1).toString(2).length);
export const plain = (col, list) => 1 + sizes(col, list);
export const dictionary = (col, list) => { const words = [...new Set(list)]; return 1 + 8 + sizes(col, words) + Math.ceil((list.length * bitsFor(words.length)) / 8); };
export const runValues = (list) => list.filter((v, i) => !i || v !== list[i - 1]);
export const runs = (col, list) => { const starts = runValues(list); return 1 + 8 + sizes(col, starts) + 8 * starts.length; };
/* v3 tries all three and keeps the shortest. `words`: the mistake of the second mission */
export function shortest(col, list, how = {}) {
  if (how.words) return { len: dictionary(col, list), kind: 'list' };
  let best = { len: plain(col, list), kind: 'plain' };
  for (const [kind, f] of [['list', dictionary], ['runs', runs]]) { const len = f(col, list); if (len < best.len) best = { len, kind }; }
  return best;
}

/* ---------- the file ---------- */
const minMax = (list) => list.reduce(([lo, hi], v) => [v < lo ? v : lo, v > hi ? v : hi], [list[0], list[0]]);
const cache = new Map();
/* how the table lies in the file of a version: its groups, the blocks in them and the footer. `ends`: the mistake of the
   first mission, where the first and the last value of a group stand in for the smallest and the biggest one */
export function layout(version, name = 'sorted', how = {}) {
  const key = `${version} ${name} ${!!how.ends} ${!!how.words}`; if (cache.has(key)) return cache.get(key);
  const rows = table(name), schema = 8 + COLS.reduce((n, c) => n + 4 + c.length + 1, 0);
  let out;
  if (version === 0) {
    const widths = COLS.map((c) => (TEXT[c] ? 4 + rows.reduce((n, r) => Math.max(n, r[c].length), 0) : 8));
    const row = 4 + widths.reduce((a, b) => a + b, 0), footer = 4 + schema + 8 + 8 + COLS.length * 17;
    out = { row, widths, footer: footer + 8, data: row * rows.length, size: row * rows.length + footer + 8, groups: [{ from: 0, rows: rows.length, blocks: {} }] };
  } else {
    const per = version === 1 ? rows.length : GROUP, groups = [];
    let footer = 4 + schema + 8, data = 0;
    for (let from = 0; from < rows.length; from += per) {
      const part = rows.slice(from, from + per), blocks = {};
      footer += 8;
      for (const col of COLS) {
        const list = part.map((r) => r[col]);
        const made = version === 3 ? shortest(col, list, how) : { len: plain(col, list), kind: 'plain' };
        const range = version === 1 ? null : how.ends ? [list[0], list.at(-1)] : minMax(list);
        blocks[col] = { len: made.len + 4, kind: made.kind, range };
        data += made.len + 4;
        footer += 17 + (range ? size(col, range[0]) + size(col, range[1]) : 0);
      }
      groups.push({ from, rows: part.length, blocks });
    }
    out = { footer: footer + 8, data, size: data + footer + 8, groups };
  }
  cache.set(key, out);
  return out;
}

export const needs = (q, col) => q.cols.includes(col) || q.where.some(([c]) => c === col);
const answers = new Map();
/* Asks a question. v0 gets order 17 by its place (read_row), everything else is read as the code reads it. */
export function ask(version, kind, name = 'sorted', how = {}) {
  const key = `${version} ${kind} ${name} ${!!how.ends} ${!!how.words}`; if (answers.has(key)) return answers.get(key);
  const q = QUESTIONS[kind], file = layout(version, name, how), rows = table(name), fits = (r) => q.where.every(([c, v]) => r[c] === v);
  let out;
  if (version === 0 && kind === 'order17') {
    const at = rows.findIndex((r) => r.id === 17);
    out = { read: file.footer + file.row, row: at, open: [true], opened: 1, found: [rows[at]] };
  } else if (version === 0) {
    out = { read: file.size, open: [true], opened: 1, found: rows.filter(fits) };
  } else {
    const open = file.groups.map((g) => !q.where.some(([c, v]) => { const range = g.blocks[c].range; return range && (v < range[0] || v > range[1]); }));
    let read = file.footer; const found = [];
    file.groups.forEach((g, i) => {
      if (!open[i]) return;
      for (const col of COLS) if (needs(q, col)) read += g.blocks[col].len;
      for (let r = g.from; r < g.from + g.rows; r++) if (fits(rows[r])) found.push(rows[r]);
    });
    out = { read, open, opened: open.filter(Boolean).length, found };
  }
  out.count = out.found.length; out.sum = out.found.reduce((n, r) => n + r.amount, 0); out.size = file.size;
  answers.set(key, out);
  return out;
}

export const kb = (n) => (n < 1000 ? `${n} B` : `${Math.round(n / 1000).toLocaleString('en-US')} KB`);
