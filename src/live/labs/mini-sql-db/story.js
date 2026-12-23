/* The four episodes, one for each version: the same table of 1,000 lamps and the same questions. Every step says one
   sentence, names the line of Rust it belongs to and gives the picture after it. How many rows are read, and what is left
   in the tables, comes out of db.js. */
import { PRODUCTS, createShop, run } from './db.js';
import { many, query, shop } from './field.js';

const rome = { op: '=', a: { column: 'city' }, b: { value: 'Rome' } }, number = { op: '=', a: { column: 'id' }, b: { value: 421 } };
export const ASKS = {
  rome: { q: { where: rome, sort: false, limit: 5 }, sql: ['SELECT * FROM lamps WHERE city = \'Rome\' LIMIT 5', 'WHERE city = \'Rome\' LIMIT 5'], filter: 'city = \'Rome\'' },
  any: { q: { where: null, sort: false, limit: 5 }, sql: ['SELECT * FROM lamps LIMIT 5', 'FROM lamps LIMIT 5'] },
  sorted: { q: { where: rome, sort: true, limit: 5 }, sql: ['SELECT * FROM lamps WHERE city = \'Rome\' ORDER BY price LIMIT 5', '\'Rome\' ORDER BY price LIMIT 5'], filter: 'city = \'Rome\'', sortBy: 'by price' },
  one: { q: { where: number, sort: false, limit: null }, sql: ['SELECT * FROM lamps WHERE id = 421', 'WHERE id = 421'], filter: 'id = 421' },
};

/* the gates of a question: which ones are needed, and what they say */
export function gatesOf(ask, lookup, more = {}) {
  const g = { scan: { out: 0, sub: lookup ? 'by the index' : 'row by row' } };
  if (ask.filter) g.filter = { out: 0, sub: ask.filter };
  if (ask.sortBy) g.sort = { out: 0, sub: ask.sortBy };
  if (ask.q.limit) g.limit = { out: 0, of: ask.q.limit };
  for (const k in more) if (g[k]) Object.assign(g[k], more[k]);
  return g;
}
const answers = (places, at = 'answer') => places.map((place, slot) => ({ place, slot, at }));

function book() {
  const steps = [], step = (say, at, view, { ask, sound = 'step', key = false } = {}) => { steps.push({ say, at, view, ask, sound, key }); };
  /* one question: `look` draws it at one moment */
  const about = (name, version, sign) => {
    const ask = ASKS[name], r = run(version, ask.q);
    return { r, look: ({ gates = {}, ...o } = {}) => query({ id: name + version + (sign || ''), sql: ask.sql, gates: gatesOf(ask, r.look !== null, gates), wants: ask.q.limit || 5, read: r.order, upto: 0, ...o }) };
  };
  return { steps, step, about };
}

function v0() {
  const { steps, step, about } = book(), { r, look } = about('rome', 0), lamps = many(PRODUCTS.length);
  step(`Mia's shop page wants 5 lamps from Rome. The database has ${lamps} lamps.`, null, look({ mia: { say: '5 from Rome?' } }));
  step(`**All ${many(r.read)}.** The first step takes the whole table, before it looks at anything.`, ['v0-run', 'let mut rows = query.table.rows.clone();'], look({ upto: r.read, lift: true, gates: { scan: { out: r.read, holds: r.order, on: true } } }), { sound: 'ride', key: true, ask: { text: 'Mia wants 5 lamps. **How many rows will this database read?**', options: [['5', 5], [many(r.match.length), r.match.length], [lamps, PRODUCTS.length]], truth: r.read } });
  step(`All of them go to the Filter. It throws ${many(r.read - r.match.length)} away, and ${r.match.length} from Rome stay.`, ['v0-run', 'rows.retain(|row| condition.is_true(row));'], look({ upto: r.read, match: r.match, gates: { scan: { out: r.read }, filter: { out: r.match.length, holds: r.match, on: true } } }));
  step(`Only now comes Limit. It keeps 5 and throws the other ${r.match.length - 5} away.`, ['v0-run', 'rows.truncate('], look({ upto: r.read, match: r.match, answer: r.answer, rows: answers(r.answer), gates: { scan: { out: r.read }, filter: { out: r.match.length }, limit: { out: 5, on: true } } }), { sound: 'yes', key: true });
  step(`Mia has her 5 lamps. For them, ${many(r.read)} rows were copied and looked at.`, null, look({ upto: r.read, match: r.match, answer: r.answer, rows: answers(r.answer), won: true, mia: { say: 'Thank you' }, gates: { scan: { out: r.read }, filter: { out: r.match.length }, limit: { out: 5 } } }), { sound: 'soft' });
  const any = about('any', 0);
  step('Now the page wants any 5 lamps. No city, no order. Nothing could be easier.', null, any.look({ mia: { say: 'Any 5?' } }));
  step(`Still the whole table first: ${many(any.r.read)} rows, for 5 lamps that could be any 5.`, ['v0-run', 'let mut rows = query.table.rows.clone();'], any.look({ upto: any.r.read, lift: true, answer: any.r.answer, match: any.r.answer, rows: answers(any.r.answer), gates: { scan: { out: any.r.read, holds: any.r.order }, limit: { out: 5, on: true } } }), { sound: 'no', key: true });
  return { steps, end: { bad: true, say: `<b>${many(r.read)} rows read for 5.</b> Who asks for less does not pay less.`, go: 'Next: v1, one row at a time' } };
}

function v1() {
  const { steps, step, about } = book(), { r, look } = about('rome', 1), [a, , , d, e] = r.match, first = PRODUCTS[0];
  const upto = (n) => ({ upto: n, match: r.match.filter((p) => p < n), answer: r.match.filter((p) => p < n) });
  const at = (n, found, more = {}) => look({ ...upto(n), rows: answers(r.match.slice(0, found)), gates: { scan: { out: n }, filter: { out: found }, limit: { out: found } }, ...more });
  step('The same question. Now Limit is asked first, and it asks down for one row.', ['v1-limit', 'self.input.next()'], look({ ask: 'a1', askTo: 0, mia: { say: '5 from Rome?' } }), { sound: 'soft' });
  step(`Scan reads row 1, a lamp from ${first.city}. The row climbs to the Filter.`, ['v1-scan', 'let row = self.table.rows.get(self.at)?;'], look({ upto: 1, now: 0, rows: [{ place: 0, at: 'filter' }], gates: { scan: { out: 1, on: true } } }), { sound: 'ride' });
  step('The Filter wants Rome. It drops the lamp and asks for the next row.', ['v1-filter', 'let row = self.input.next()?;'], look({ upto: 1, ask: 'a2', askTo: 1, crash: ['r0'], gates: { scan: { out: 1 }, filter: { out: 0, on: true } } }), { sound: 'no' });
  step(`Row ${a + 1} is from Rome. It passes the Filter and Limit: the first lamp for Mia.`, ['v1-filter', 'return Some(row);'], at(a + 1, 1, { now: a, gates: { scan: { out: a + 1 }, filter: { out: 1, on: true }, limit: { out: 1 } } }), { sound: 'yes', key: true });
  step(`Ask, read one, check it. Row after row, four lamps turn up in ${d + 1} rows.`, ['v1-limit', 'self.left -= 1;'], at(d + 1, 4, { ask: 'a3', askTo: d, gates: { scan: { out: d + 1, on: true }, filter: { out: 4 }, limit: { out: 4 } } }), { sound: 'ride' });
  step(`**${r.read}.** Row ${e + 1} has the fifth lamp. Limit closes its tap, and nobody below works again.`, ['v1-limit', 'return None;'], at(r.read, 5, { shut: true, won: true, gates: { scan: { out: r.read }, filter: { out: 5 }, limit: { out: 5, on: true } } }), { sound: 'hit', key: true, ask: { text: 'One lamp in ten is from Rome. **How many rows are read for 5 of them?**', options: [['5', 5], [String(e + 1), e + 1], [many(PRODUCTS.length), PRODUCTS.length]], truth: r.read } });
  const s = about('sorted', 1);
  step('Next, Mia wants the 5 cheapest lamps from Rome. That is ORDER BY price.', ['v1-chain', 'top = count("Sort".into()'], s.look({ ask: 'a4', askTo: 0, mia: { say: 'Cheapest 5?' } }), { sound: 'soft' });
  step(`**All ${many(s.r.read)}.** The cheapest may be the last row, so Sort asks for every row first.`, ['v1-sort', 'while let Some(row) = self.input.next()'], s.look({ upto: s.r.read, match: s.r.match, gates: { scan: { out: s.r.read }, filter: { out: s.r.match.length }, sort: { out: 0, holds: s.r.match, on: true } } }), { sound: 'ride', key: true, ask: { text: '**How many rows are read for the 5 cheapest?**', options: [['5', 5], [String(e + 1), e + 1], [many(PRODUCTS.length), PRODUCTS.length]], truth: s.r.read } });
  step('Only then does Sort give rows away, the cheapest first. Limit takes 5 of them.', ['v1-sort', 'rows.sort_by('], s.look({ upto: s.r.read, match: s.r.match, answer: s.r.answer, rows: answers(s.r.answer), shut: true, gates: { scan: { out: s.r.read }, filter: { out: s.r.match.length }, sort: { out: 5, holds: s.r.match, on: true }, limit: { out: 5 } } }), { sound: 'yes' });
  const one = about('one', 1);
  step('Then Mia clicks on one lamp, number 421. Scan starts at row 1 once more.', ['v1-scan', 'self.at += 1;'], one.look({ upto: 80, now: 79, ask: 'a5', gates: { scan: { out: 80, on: true } } }));
  step(`It finds 421 and goes on to the end. Nobody told it that there is only one.`, ['v1-scan', 'self.read.set('], one.look({ upto: one.r.read, match: one.r.match, answer: one.r.answer, rows: answers(one.r.answer), gates: { scan: { out: one.r.read, on: true }, filter: { out: 1 } } }), { sound: 'no', key: true });
  return { steps, end: { bad: true, say: `<b>${many(one.r.read)} rows for one lamp.</b> Scan has no idea where number 421 stands.`, go: 'Next: v2, an index' } };
}

/* the two tables before Mia comes: two orders, both paid */
export function opened(version, how) {
  const t = createShop({ version, how }); t.order(1, 'Ben'); t.pay(1, 20); t.order(2, 'Eli'); t.pay(2, 35); return t;
}
export const copy = (t) => ({ orders: [...t.orders], payments: [...t.payments], index: [...t.index], notes: t.notes && [...t.notes] });
export const CHIPS = { begin: ['BEGIN', 'BEGIN'], order: ['INSERT order 3', 'order 3'], paid: ['INSERT payment 30', 'pay 30'], bad: ['INSERT payment \'ten\'', 'pay \'ten\''], commit: ['COMMIT', 'COMMIT'] };

function v2() {
  const { steps, step, about } = book(), { r, look } = about('one', 2), key = 421;
  const ix = (n) => ({ index: { look: key, step: n } });
  step('The same lamps, now with an index on id: a sorted list that knows where each number is.', ['v2-add', 'self.places.entry(value).or_default().push(place);'], look({ ...ix(0), mia: { say: 'Lamp 421?' } }), { sound: 'soft', key: true });
  step('Mia asks for lamp 421 again. The list is sorted, so one look finds the right hundred.', ['v2-find', 'let index = table.index_on(*place)?;'], look({ ...ix(1), ask: 'b1', gates: { scan: { out: 0, on: true } } }));
  step('Inside that hundred, one more look finds the right ten.', ['v2-find', 'let index = table.index_on(*place)?;'], look({ ...ix(2), gates: { scan: { out: 0, on: true } } }));
  step('A third look finds the number, and next to it the place of its row.', ['v2-find', 'Some((index, value))'], look({ ...ix(3), gates: { scan: { out: 0, on: true } } }), { sound: 'hit' });
  step('**One.** Lookup goes to that square and reads it. The other 999 stay dark.', ['v2-lookup', 'Some(self.table.rows[place].clone())'], look({ ...ix(3), upto: 1, match: r.match, answer: r.answer, rows: answers(r.answer), won: true, mia: { say: 'Thank you' }, gates: { scan: { out: r.read, on: true }, filter: { out: 1 } } }), { sound: 'yes', key: true, ask: { text: 'The list knows the place of 421. **How many rows are read now?**', options: [['1', 1], ['421', 421], [many(PRODUCTS.length), PRODUCTS.length]], truth: r.read } });
  const s = about('sorted', 2);
  step('The cheapest lamps from Rome again. This list is sorted by number, not by city or price.', ['v2-find', 'match condition {'], s.look({ index: { look: null }, mia: { say: 'Cheapest 5?' } }), { sound: 'soft' });
  step(`So it is Scan, Filter and Sort as before, and all ${many(s.r.read)} squares burn.`, ['v2-run', 'None => crate::v1::run(query),'], s.look({ index: { look: null }, upto: s.r.read, match: s.r.match, answer: s.r.answer, rows: answers(s.r.answer), gates: { scan: { out: s.r.read, on: true }, filter: { out: s.r.match.length }, sort: { out: 5, holds: s.r.match }, limit: { out: 5 } } }), { sound: 'no' });
  /* two statements that belong together */
  const t = opened(2), table = (more) => shop({ v: 2, id: 'two', ...copy(t), ...more }), chips = [CHIPS.order, CHIPS.bad];
  step('One thing is still wrong. An order is two rows: the order, and its payment.', null, table({ sql: chips, at: -1 }), { sound: 'soft', key: true });
  t.order(3, 'Mia'); step('Mia orders a lamp. The order goes into its table, and into the index.', ['v2-add', 'self.places.entry(value).or_default().push(place);'], table({ sql: chips, at: 0, lit: [3] }), { sound: 'ride' });
  const paid = t.pay(3, 'ten'); step('The payment has a mistake: its amount is a word. That row is refused.', null, table({ sql: chips, at: 1, bad: true, refused: { id: 3 } }), { sound: 'no' });
  const half = !paid && t.orders.some((o) => o.id === 3) && !t.payments.some((p) => p.id === 3);
  step('But the order is in. Mia will get a lamp that nobody has paid for.', null, table({ sql: chips, at: 1, bad: true, hurt: half ? [t.orders.at(-1).k] : [], lonely: half, say: 'Did I pay?', tone: 'bad' }), { sound: 'off', key: true });
  return { steps, end: { bad: true, say: '<b>Half done.</b> Two changes belong together, and only one of them happened.', go: 'Next: v3, transactions' } };
}

function v3() {
  const { steps, step } = book(), t = opened(3), chips = [CHIPS.begin, CHIPS.order, CHIPS.bad, CHIPS.commit];
  const table = (more) => shop({ v: 3, id: 'bad', ...copy(t), sql: chips, ...more });
  step('The same shop. This time the two statements stand between BEGIN and COMMIT.', ['v3-execute', 'match self.run(statement) {'], table({ at: -1, say: 'One lamp, please' }), { sound: 'soft' });
  t.begin(); step('BEGIN opens a stack of notes. Every change will leave a note: how to take it back.', ['v3-insert', 'self.remember('], table({ at: 0 }));
  t.order(3, 'Mia'); step('The order goes in, and a note goes on the stack: take back the order.', ['v3-insert', 'self.remember('], table({ at: 1, lit: [3], fresh: [t.orders.at(-1).k] }), { sound: 'ride', key: true });
  step('The payment fails again. This time the database has something to reach for.', ['v3-execute', 'Err(error) => {'], table({ at: 2, bad: true, refused: { id: 3 }, fresh: [t.orders.at(-1).k] }), { sound: 'no' });
  const gone = t.orders.at(-1).k; t.rollback(); const left = t.orders.some((o) => o.id === 3) ? 'all' : t.index.some((e) => e.id === 3) ? 'entry' : 'nothing';
  step('**Nothing.** The note is played: the order is taken out, and its index entry too.', ['v3-cut', 'index.forget_newest(&row);'], table({ at: 2, bad: true, crash: [gone] }), { sound: 'hit', key: true, ask: { text: 'The database reads its notes. **What is left of Mia\'s order?**', options: [['The order', 'all'], ['Only its index entry', 'entry'], ['Nothing', 'nothing']], truth: left } });
  step('The tables and the index look as before. All of it happened, or none of it.', ['v3-rollback', 'while let Some(change) = undo.pop() {'], table({ at: -1 }), { sound: 'yes' });
  const good = [CHIPS.begin, CHIPS.order, CHIPS.paid, CHIPS.commit];
  t.begin(); t.order(3, 'Mia'); t.pay(3, 30); step('Mia tries again, with a real amount. Order and payment go in, with two notes.', ['v3-insert', 'self.remember('], table({ id: 'good', sql: good, at: 2, lit: [3], fresh: [t.orders.at(-1).k, t.payments.at(-1).k] }), { sound: 'ride', key: true });
  t.commit(); step('COMMIT throws the notes away. Both rows are there to stay.', ['v3-rollback', 'let Some(mut undo) = self.undo.take()'], table({ id: 'good', sql: good, at: 3 }), { sound: 'yes', key: true });
  const got = t.ask(3);
  step('Mia opens her order. The index leads to one row, so she sees one lamp.', ['v3-cut', 'for index in &mut self.indexes {'], table({ id: 'good', sql: good, at: 4, lit: [3], asked: { q: 'WHERE id = 3', rows: got.rows.map((o) => `${o.id}: ${o.who}, a lamp`) }, say: 'One lamp. Good.' }), { sound: 'yes' });
  return { steps, end: { say: '<b>All of it, or none of it.</b> Now ask your own questions, and try to break it.', go: null } };
}

export const stories = [v0, v1, v2, v3];
