/* The shop under questions, for "Break it" and the missions. One question after the other runs on the table of 1,000
   lamps, and the harms ask a certain one, or break an order halfway. How fast a row is read is a setting of this
   simulation, not a measurement. What is read and given comes out of db.js. */
import { CITIES, N, PRODUCTS, createShop, parseWhere, run } from './db.js';
import { many, query, shop } from './field.js';
import { ASKS, CHIPS, copy, gatesOf, opened } from './story.js';

export const ROW = 30, FIRST = 40, FAST = 2;                        // ms here: the first rows one by one, then faster
const ASK = .45, LOOK = .3, ALL = .7, HOLD = .6, SHOW = 1.9, HELD = 5.5;   // seconds. HELD: how long a result stays
const time = (n) => (Math.min(n, FIRST) * ROW + Math.max(0, n - FIRST) * FAST) / 1000, rowsAt = (s) => (s * 1000 <= FIRST * ROW ? s * 1000 / ROW : FIRST + (s * 1000 - FIRST * ROW) / FAST);
const city = (name) => ({ op: '=', a: { column: 'city' }, b: { value: name } });

/* a question as the machine runs it: { q, sql, filter, sortBy, wants } */
const fromCity = (name, limit, sort = false) => ({ q: { where: city(name), sort, limit }, sql: [`SELECT * FROM lamps WHERE city = '${name}'${sort ? ' ORDER BY price' : ''} LIMIT ${limit}`, `'${name}'${sort ? ' ORDER BY price' : ''} LIMIT ${limit}`], filter: `city = '${name}'`, sortBy: sort ? 'by price' : null });
const byNumber = (id) => ({ q: { where: { op: '=', a: { column: 'id' }, b: { value: id } }, sort: false, limit: null }, sql: [`SELECT * FROM lamps WHERE id = ${id}`, `WHERE id = ${id}`], filter: `id = ${id}` });
export function own(text, limit) {
  const p = parseWhere(text), sql = [`SELECT * FROM lamps WHERE ${text} LIMIT ${limit}`, `WHERE ${text}`];
  return p.error ? { error: p.error, sql, q: null } : { q: { where: p.where, sort: false, limit }, sql, filter: 'your WHERE' };
}
const HARMS = { five: () => fromCity('Rome', 5), paris: () => fromCity('Paris', 5), sorted: () => fromCity('Rome', 5, true) };

/* how: what a mission changed. With `how` the machine is in a mission: it counts wrong answers, not rows read */
export function createLive({ version = 1, limit = 5, ask = 'rome', where = 'price < 9', index = 'on', how, same = null, random = Math.random } = {}) {
  const live = { version, limit, ask, where, index, result: null }, task = how !== undefined, code = how || {};
  let job = null, typed = false, turn = 0, harm = null, scene = null, pending = null, asked = null, guessOn = false, shown = 0, events = [], serial = 0;

  const chosen = () => {
    if (typed) return own(live.where, live.limit);
    if (live.ask === 'sorted') return fromCity('Rome', live.limit, true);
    if (live.ask === 'id') return byNumber(turn ? 1 + Math.floor(random() * N) : 421);
    return fromCity(turn % 3 ? CITIES[Math.floor(random() * CITIES.length)] : 'Rome', live.limit);
  };
  function start(what = chosen(), mine = null) {
    const id = ++serial; if (!what.q) { job = { id, what, r: { read: 0, order: [], match: [], answer: [] }, phase: 'wrong', t: 0, seen: 0, at: new Map(), harm: mine }; return; }
    const q = { ...what.q, index: live.index === 'on' }, r = run(live.version, q, code); job = { id, what, q, r, phase: 'ask', t: 0, seen: 0, found: 0, at: new Map(), harm: mine };
  }
  start(HARMS.five && fromCity('Rome', limit));

  /* ---------- one question, phase by phase ---------- */
  const go = (phase) => { job.phase = phase; job.t = 0; };
  function step(dt) {
    const j = job, r = j.r; j.t += dt;
    if (j.phase === 'wrong') return;
    if (j.phase === 'ask') { if (j.t > ASK) go(r.look !== null ? 'look' : live.version ? 'read' : 'all'); return; }
    if (j.phase === 'look') { if (j.t > LOOK * 3.4) { go('read'); events.push(['step', .5]); } return; }
    if (j.phase === 'all') { if (j.t > ALL * 2) { j.seen = r.read; go('hold'); } return; }
    if (j.phase === 'read') {
      j.seen = Math.min(r.read, Math.floor(rowsAt(j.t)) + 1); while (j.found < r.match.length && r.order.indexOf(r.match[j.found]) < j.seen) { j.at.set(r.match[j.found], j.t); j.found++; if (j.found < 8) events.push(['soft', .3]); }
      if (j.t > time(r.read) + .25) go('hold'); return;
    }
    if (j.phase === 'hold') { if (j.t > (j.what.q.sort ? HOLD * 1.6 : .2)) { go('show'); if (!j.harm) events.push(['step', .25]); } return; }
    if (j.phase === 'show' && j.t > (j.harm ? .9 : SHOW)) { if (j.harm) finishQuery(j); else { turn++; start(); } }
  }

  /* ---------- breaking it ---------- */
  function result(r) { live.result = { ...r, version: live.version }; shown = 0; events.push(['result', live.result]); harm = null; }
  function finishQuery(j) {
    const given = j.r.answer.length, right = run(live.version, { ...j.q }, {}).answer, missing = right.filter((p) => !j.r.answer.includes(p)).length;
    result(task ? { harm: j.harm, kind: 'wrong', broken: missing, given, wanted: right.length, read: j.r.read } : { harm: j.harm, kind: 'waste', broken: j.r.read - given, given, read: j.r.read });
    j.harm = null; j.t = 0;
  }
  function fire(id) {
    harm = id; live.result = null;
    if (HARMS[id]) { scene = null; return start(HARMS[id](), id); }
    scene = { id, t: 0, i: -1, shop: opened(Math.max(0, live.version), code), v: live.version === 3 ? 3 : 2, look: {} }; events.push(['step', .4]);
  }
  const press = (id) => () => {
    if (live.busy) return; asked = null; if (guessOn && !task) { live.result = null; pending = id; return; } fire(id);
  };
  for (const id of ['five', 'paris', 'sorted', 'fail', 'kill']) live[id] = press(id);

  /* two statements: the order, then its payment, and something goes wrong in between */
  function acts(s) {
    const t = s.shop, three = s.v === 3, fail = s.id === 'fail', bad = [CHIPS.order, fail ? CHIPS.bad : CHIPS.paid], wrap = (l) => (three ? [CHIPS.begin, ...l, CHIPS.commit] : l), o = three ? 1 : 0, chips = wrap(bad), good = wrap([CHIPS.order, CHIPS.paid]);
    const list = [
      [.8, () => { s.look = { sql: chips, at: -1 }; }],
      [.9, () => { t.begin(); t.order(3, 'Mia'); s.look = { sql: chips, at: o, lit: [3], fresh: [t.orders.at(-1).k] }; events.push(['step', .5]); }],
      [1.1, () => { if (fail) { const keep = t.notes && [...t.notes]; s.look = { sql: chips, at: o + 1, bad: true, refused: { id: 3 }, keep }; events.push(['no']); } else { s.look = { sql: chips, at: o, dead: true, say: 'The shop stops', tone: 'bad' }; events.push(['off']); } }],
    ];
    list.push([1.4, () => {
      if (!three) { s.look = { sql: chips, at: fail ? o + 1 : o, bad: fail, lonely: true, hurt: [t.orders.at(-1).k], dead: !fail }; events.push(['no']); return; }
      const gone = t.orders.at(-1).k; if (fail) t.pay(3, 'ten'); else t.rollback(); s.look = { sql: chips, at: fail ? o + 1 : -1, bad: fail, crash: [gone] }; events.push(['hit']);
    }]);
    if (task) list.push([1.3, () => { t.begin(); t.order(3, 'Mia'); t.pay(3, 30); t.commit(); s.look = { sql: good, at: good.length - 1, lit: [3], id: 'good' }; events.push(['step', .5]); }],
      [1.5, () => { const got = t.ask(3); s.got = got; s.look = { sql: good, at: good.length, lit: [3], id: 'good', asked: { q: 'WHERE id = 3', rows: got.rows.map((r) => `${r.id}: ${r.who}, a lamp`), bad: got.rows.length !== 1 } }; events.push([got.rows.length === 1 ? 'yes' : 'no']); }]);
    return list;
  }
  function play(dt) {
    scene.list ||= acts(scene); scene.t -= dt; if (scene.t > 0) return;
    const next = scene.list[++scene.i]; if (next) { scene.t = next[0]; next[1](); return; }
    const half = scene.shop.orders.some((o) => o.id === 3) && !scene.shop.payments.some((p) => p.id === 3), got = scene.got;
    result(task ? { harm: scene.id, kind: 'wrong', broken: got.rows.length === 1 && !got.dead ? 0 : 1, rows: got.rows.length } : { harm: scene.id, kind: 'half', broken: half ? 1 : 0 });
    scene.done = true;
  }

  live.tick = (dt) => {
    shown += dt; if (pending) return;
    if (scene) { if (!scene.done) play(dt); else if (shown > HELD) { scene = null; live.result = null; turn++; start(); } return; }
    if (live.result && shown > HELD) live.result = null;
    if (job.phase === 'show' && !job.harm && live.result) return;
    step(dt);
  };
  live.changed = (id) => { if (live.busy) return; if (id === 'where') typed = true; if (id === 'ask') typed = false; turn = 0; scene = null; live.result = null; start(); };
  live.events = () => { const l = events; events = []; return l; };
  Object.defineProperties(live, { busy: { get: () => !!(harm || pending) }, job: { get: () => job } });

  /* [what stands there, is it bad], in the order of lab.meters */
  const count = () => {
    if (scene || !job.q) return [0, 0]; const j = job, read = j.phase === 'ask' || j.phase === 'look' ? 0 : j.phase === 'all' ? j.r.read : j.seen;
    const given = j.phase === 'show' ? j.r.answer.length : j.what.q.sort || !live.version ? 0 : j.found; return [read, given];
  };
  live.meters = () => { const [read, given] = count(), waste = job.phase === 'show' && !scene ? read - given : 0; return [[many(read), false], [many(given), false], [many(waste), waste > 100]]; };

  /* ---------- the picture ---------- */
  live.view = (room) => {
    if (scene) {
      const l = scene.look;
      return shop({ v: scene.v, id: l.id || 'bad', ...copy(scene.shop), quick: true, ...l, notes: l.keep || (scene.shop.notes && [...scene.shop.notes]) })(room);
    }
    const j = job, r = j.r, v = live.version, done = j.phase === 'show', read = j.phase === 'all' ? r.read : done || j.phase === 'hold' ? r.read : j.seen, sort = !!j.what.q?.sort;
    const found = v === 0 ? (j.phase === 'all' && j.t < ALL ? [] : j.phase === 'ask' ? [] : r.match) : r.match.slice(0, done || j.phase === 'hold' ? r.match.length : j.found || 0);
    const rows = done ? r.answer.slice(0, 9).map((place, slot) => ({ place, slot, at: 'answer', ms: 420 })) : !v || sort ? [] : found.slice(0, 9).map((place, slot) => ({ place, slot, at: j.t - j.at.get(place) < .2 && j.phase === 'read' ? 'square' : 'answer', ms: 420 }));
    const gates = j.what.q ? gatesOf({ ...j.what, q: j.what.q }, r.look !== null, {
      scan: { out: read, holds: v === 0 && j.phase === 'all' && j.t < ALL ? r.order : null, on: j.phase === 'read' || j.phase === 'all' },
      filter: { out: found.length, holds: v === 0 && j.phase === 'all' && j.t >= ALL ? r.match : null, on: j.phase === 'all' && j.t >= ALL },
      sort: { out: done ? r.answer.length : 0, holds: sort && j.phase !== 'ask' ? found : null, on: j.phase === 'hold' && sort },
      limit: { out: done ? r.answer.length : v && !sort ? found.length : 0, on: done },
    }) : {};
    const looking = r.look !== null && j.q && (v >= 2), stepNow = j.phase === 'ask' ? 0 : j.phase === 'look' ? Math.min(3, 1 + Math.floor(j.t / LOOK)) : 3;
    return query({
      id: 'l' + j.id, quick: true, sql: j.what.sql, bad: j.phase === 'wrong', gates, wants: j.what.q?.limit || 5, total: done ? r.answer.length : undefined, read: r.order, upto: read, match: found, answer: done ? r.answer : sort ? [] : found, now: j.phase === 'read' && j.seen < r.read && j.seen < 60 ? r.order[j.seen - 1] : null,
      rows, lift: v === 0 && j.phase === 'all' && j.t < ALL, shut: v > 0 && !sort && j.q?.limit && j.found === j.q.limit, ask: j.phase === 'ask' || j.phase === 'look' ? 'l' + j.id : null, askTo: r.look !== null ? null : r.order[0], won: done && live.result?.kind === 'wrong' && !live.result.broken,
      missing: task && done && live.result?.kind === 'wrong' ? live.result.broken : 0, index: v >= 2 && live.index === 'on' && j.q ? { look: looking ? j.q.where && r.order[0] + 1 : null, step: stepNow } : null,
    })(room);
  };

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task: inTask = false } = {}) => {
    guessOn = guessing; const is = (text, bad = false, ...a) => ({ text, bad, acts: a });
    if (pending) {
      const id = pending, q = HARMS[id], truth = q ? run(live.version, { ...q().q, index: live.index === 'on' }, code).read : live.version < 3;
      const options = q ? [['1,000 rows', 1000], [id === 'paris' ? 'No row' : '5 rows', id === 'paris' ? 0 : 5], ['43 rows', 43]] : [['Yes, one order', true], ['No', false]];
      const choose = (value) => () => { asked = value === truth ? 'Right.' : 'Not this time.'; events.push([value === truth ? 'yes' : 'no']); pending = null; fire(id); };
      const words = { five: 'Mia wants 5 lamps from Rome.', paris: 'Mia wants 5 lamps from Paris. No lamp comes from there.', sorted: 'Mia wants the 5 cheapest lamps from Rome.', fail: 'An order goes in, and then its payment fails.', kill: 'The shop stops between an order and its payment.' }[id];
      return { text: `${words} **${q ? 'How many rows will be read?' : 'Is an order left without a payment?'}**`, ask: true, acts: options.map(([w, x]) => [w, choose(x)]) };
    }
    if (scene && !scene.done) return is(scene.look.dead ? 'The shop has stopped between its two statements. The database is still running.' : scene.look.asked ? 'Mia asks for order 3.' : scene.look.id === 'good' ? 'Mia tries again, with a real amount.' : scene.look.lonely ? 'The order is in, and nobody has paid for it.' : scene.look.crash ? 'The notes are played backwards, and the order is taken out.' : scene.look.bad ? 'The payment is refused: its amount is a word.' : 'Mia orders a lamp. The order goes in first, then the payment.', !!(scene.look.bad && !scene.look.crash));
    if (harm && job.harm) return is(harm === 'sorted' ? 'The cheapest lamps from Rome. Watch how far the squares light up.' : harm === 'paris' ? 'Five lamps from Paris, please. Watch the squares.' : 'Five lamps from Rome, please. Watch the squares.');
    if (live.result) { const t = verdict(live.result); return { text: (asked ? `**${asked}** ` : '') + t.text, bad: t.bad, acts: t.go && !inTask ? [[`Try v${t.go}`, () => { live.result = null; to(t.go); }]] : [] }; }
    if (job.phase === 'wrong') return is(job.what.error, true);
    const lead = ['Every question lifts the whole table first.', 'A row is read only when the step above asks for it.', 'A question for one number goes down the index first.', 'As v2, and two changes can be kept together.'][live.version];
    return is(`${lead} **Pick a question, or type your own WHERE.**`);
  };
  return live;
}

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => (r.kind === 'waste' ? [many(r.broken), r.broken > 100, `${many(r.broken)} rows read for nothing`] : [String(r.broken), r.broken > 0, r.broken ? 'one order without a payment' : 'nothing half done']);
export const found = (r) => (r.kind === 'waste' ? `${many(r.broken)} rows read for nothing` : r.kind === 'half' ? 'An order without a payment' : r.rows !== undefined ? 'One order, listed twice' : `${r.broken} of ${r.wanted} lamps are missing`);

/* what a harm did, in words: { text, bad, go } */
export function verdict(r) {
  if (r.kind === 'wrong') {
    if (r.rows !== undefined) return r.broken ? { text: `**One order, ${r.rows} answers.** The index kept an entry of the order that was taken back. Now two entries lead to one row.`, bad: true } : { text: '**The answer is right: one order.** The notes took back the row and its index entry.' };
    return r.broken ? { text: `**Mia asked for ${r.wanted} lamps and got ${r.given}.** Only ${r.read} rows were read, and the Filter never saw the others.`, bad: true } : { text: `**The answer is right: ${r.given} lamps.** This question does not show the mistake.` };
  }
  if (r.kind === 'half') {
    if (r.broken) return { text: `**An order without a payment.** ${r.harm === 'kill' ? 'The shop stopped between the two statements.' : 'The second statement failed, and the first one stayed.'}`, bad: true, go: 3 };
    return { text: r.harm === 'kill' ? '**Nothing is left half done.** The request ended without COMMIT, so the database took the order back.' : '**Nothing is left half done.** The notes took the order out again, and its index entry too.' };
  }
  if (r.harm === 'paris') return { text: `**${many(r.read)} rows read, and no lamp is from Paris.** Only the last row could tell.`, bad: true };
  if (r.harm === 'sorted') return { text: `**${many(r.broken)} rows read for nothing.** The cheapest may be in the last row, so every row has to be seen.`, bad: true };
  return r.version ? { text: `**Only ${many(r.broken)} rows read for nothing.** Limit stopped at row ${r.read}, and ${many(N - r.read)} squares stayed dark.` } : { text: `**${many(r.broken)} rows read for nothing.** The whole table was lifted for ${r.given} lamps.`, bad: true, go: 1 };
}
export { ASKS, PRODUCTS };
