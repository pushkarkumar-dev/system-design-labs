/* Does the database on the page do what the real one does? This writes down the table of 1,000 lamps, and for many
   questions how many rows each version reads and which rows come back. Then the two orders of the page, with a payment
   that fails, with and without BEGIN. labs/mini-sql-db/tests/page.rs asks the Rust database the same.
   node tools/labs_check.mjs mini-sql-db --write makes the list again after a change. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PRODUCTS, createShop, parseWhere, run } from './db.js';

/* [WHERE, ORDER BY price?, LIMIT] */
const ASKS = [[null, false, 5], [null, false, null], ["city = 'Rome'", false, 5], ["city = 'Rome'", false, 100], ["city = 'Rome'", false, 101], ["city = 'Oslo'", false, 1], ["city = 'Paris'", false, 5],
  ["city = 'Rome'", true, 5], [null, true, 3], ['id = 421', false, null], ['421 = id', false, 5], ['id = 5000', false, null], ["id = 421 AND city = 'Kyiv'", false, 5], ['price < 9 AND id = 7', false, null],
  ['id = 3 OR id = 43', false, null], ['price < 9', false, 5], ["price < 20 AND city = 'Oslo'", false, 5], ["NOT (price >= 5 OR city = 'Rome')", false, 7], ["city <> 'Lima' AND price <= 4", false, null], ['price > 98 OR price = 2', true, 5]];
const where = (text) => { if (!text) return null; const p = parseWhere(text); if (p.error) throw new Error(`${text}: ${p.error}`); return p.where; };

function queries() {
  const out = [];
  for (const [text, sort, limit] of ASKS) {
    const sql = `SELECT id FROM lamps${text ? ` WHERE ${text}` : ''}${sort ? ' ORDER BY price' : ''}${limit === null ? '' : ` LIMIT ${limit}`}`;
    for (const v of [0, 1, 2]) { const r = run(v, { where: where(text), sort, limit }); out.push(`ask ${v} ${r.read} ${r.answer.map((p) => PRODUCTS[p].id).join(',') || '-'} ${sql}`); }
  }
  return out;
}

/* the two tables of the page: what the database says to each statement, and what a question for order 3 gives after it */
function shops() {
  const out = [];
  for (const three of [false, true]) {
    const t = createShop({ version: three ? 3 : 2 }), say = (ok, sql) => out.push(`sql ${ok ? 'ok' : 'refused'} ${sql}`), see = () => { const got = t.ask(3); out.push(`see ${got.rows.length} ${got.read} ${t.orders.length} ${t.payments.length}`); };
    out.push('shop'); t.order(1, 'Ben'); t.pay(1, 20); t.order(2, 'Eli'); t.pay(2, 35);
    const two = (amount) => { t.begin(); t.order(3, 'Mia'); const ok = t.pay(3, amount); if (ok) t.commit(); const inside = `INSERT INTO orders VALUES (3, 'Mia'); INSERT INTO payments VALUES (3, ${typeof amount === 'number' ? amount : `'${amount}'`})`; say(ok, three ? `BEGIN; ${inside}; COMMIT` : inside); see(); };
    two('ten'); if (three) two(30);
  }
  return out;
}

export const cases = () => ['# Made by: node tools/labs_check.mjs mini-sql-db --write. What the database on the page did. tests/page.rs asks the real one.',
  ...PRODUCTS.map((p) => `row ${p.id} ${p.city} ${p.price}`), ...queries(), ...shops(), ''].join('\n');

export default function check({ fail, write, root }) {
  const file = join(root, 'labs/mini-sql-db/tests/page.txt'), now = cases(); if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/mini-sql-db/tests/page.txt is not what the page does: run --write and the tests');
}
