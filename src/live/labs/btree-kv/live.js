/* The hotel under traffic, for "Break it" and the missions. Time runs 100 times slower than in a real machine, so that one
   can follow a light from page to page. Reading a page takes READ milliseconds here and writing one WRITE: these are
   settings of this simulation, not measurements. The pages are real (pages.js). Who is lost after a crash is found out by
   looking up everybody who had a card. */
import { ROOT, createTree, isLeaf, sizeFor } from './pages.js';
import { book, shot } from './book.js';
import { BEN, CEM, FIRST } from './story.js';

export const READ = 1.5, WRITE = 3, SLOW = 100;                   // ms of the machine, times slower
const long = (ms) => ms * SLOW / 1000, FULL = 22, WING = ['30', '59'], REMEMBER = 14;   // guests in the hotel, the rooms that can be closed, seconds a result stays
const LAST = { ask: .17, walk: long(READ), see: .36, put: .2, full: .34, crack: .5, up: .36, gone: .24, join: .46, low: .4, log: long(WRITE), page: long(WRITE), ok: .14 };
const NAMES = 'Ada Abe Amy Art Ava Bea Bob Cat Cleo Dan Dee Don Eda Eva Flo Gil Guy Hans Ian Ivy Jan Jim Joy Kai Kay Kit Lea Lee Liv Lou Luc Max May Meg Moe Nan Nia Nik Oda Oli Pam Pat Paz Pia Ray Rex Rob Ron Roy Sam Sue Tim Uma Una Val Vic Wim Yan Zoe'.split(' ').filter((n) => n.length === 3);
const some = (n, one, many = one + 's') => `${n === 1 ? 'One' : n} ${n === 1 ? one : many}`, mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;

/* how: what a mission changed in the code (pages.js). same: the machine before the version switch was moved */
export function createLive({ version = 1, rate = 70, lines = 4, how = {}, same = null, random = Math.random } = {}) {
  const live = { version, rate, lines, result: null }, sync = how.sync !== false, code = { ...how }, pick = (l) => l[Math.floor(random() * l.length)];
  let t = null, cards = new Map(), queue = [], op = null, ids = 0, serial = 0, seal = {}, clock = 0, next = .6;   // the tree, who has a card, who waits, the one at the desk
  let down = null, before = null, harm = null, armed = null, reading = null, list = null, rush = [], lost = [], asked = null, shown = 0, closed = 0, back = 0, events = [], writes = [], packet = '';
  let pic = null; const touch = () => { pic = null; };

  /* ---------- the book ---------- */
  const fresh = () => { t = createTree({ version, size: sizeFor(live.lines), how: code }); seal = {}; writes = []; touch(); }, commit = (w) => { if (!w) return; t.commit(w); for (const p of w.changed) seal[p.id] = ++serial; if (how.sync === false && version > 1) while (t.land() !== null); touch(); };
  const checkIn = (r, n) => { commit(t.insert(r, n)); cards.set(r, n); }, fill = (l) => { fresh(); cards = new Map(); for (const [r, n] of l) checkIn(r, n); };
  const name = () => { const used = new Set(cards.values()), l = NAMES.filter((n) => !used.has(n)); return pick(l.length ? l : NAMES); };
  /* all leaves with the rooms that belong to them: { id, keys, from, to } */
  function leaves() { const out = [], visit = (id, from, to, deep) => { const p = t.look(id); if (!p || deep > 9) return; if (isLeaf(p)) out.push({ id, keys: p.keys, from, to }); else p.children.forEach((c, i) => visit(c, i ? p.keys[i - 1] : from, p.keys[i] ?? to, deep + 1)); }; visit(ROOT, '10', 'a', 0); return out; }
  const shut = (r) => closed > clock && r >= WING[0] && r <= WING[1], freeIn = (l) => { const out = []; for (let n = 10; n < 100; n++) { const r = String(n); if (r >= l.from && r < l.to && !cards.has(r) && !shut(r)) out.push(r); } return out; };
  const start = () => { const l = [...FIRST, BEN, CEM]; while (l.length < FULL - 2) { const r = String(10 + Math.floor(random() * 90)), n = pick(NAMES); if (!l.some((q) => q[0] === r || q[1] === n)) l.push([r, n]); } return l; };
  fill(same ? [...same.cards] : start()); 
  /* a mission about the crack: the book was written by the good code. The line is missing since yesterday, and one page has cracked since then */
  if (how.link === false) { code.link = true; fill(start()); const l = leaves().filter((q) => q.from > WING[0] && q.to <= '60' && freeIn(q).length > live.lines - q.keys.length).sort((a, b) => b.keys.length - a.keys.length)[0]; code.link = false; for (let i = l ? l.keys.length : 9; i <= live.lines; i++) checkIn(pick(freeIn(l)), name()); }
  if (same) { queue = same.queue.filter((p) => !p.kind).map((p) => ({ id: p.id })); ids = same.ids; }

  /* ---------- one guest after the other, as in the code ---------- */
  const go = (phase) => { op.phase = phase; op.left = op.all = LAST[phase]; touch(); };
  function begin(p) {
    const n = cards.size, fixed = p.kind, x = random(), into = Math.min(.92, Math.max(.06, .4 + (FULL - n) * .07)), away = Math.min(.8, Math.max(0, .3 + (n - FULL) * .06)); op = { ...p, at: -1 };
    if (!fixed) { op.kind = x < into ? 'in' : x < into + away && n > 4 ? 'out' : 'ask'; if (!n) op.kind = 'in'; }
    if (op.kind === 'in' && !op.room) { const l = leaves().filter((q) => freeIn(q).length), full = l.filter((q) => q.keys.length >= live.lines - 1), q = random() < .3 && full.length ? pick(full) : null; op.room = q ? pick(freeIn(q)) : pick(l.flatMap(freeIn)); if (!op.room) op.kind = 'ask'; }
    if (op.kind !== 'in') op.room = op.room && cards.has(op.room) ? op.room : pick([...cards.keys()]); if (!op.room) { op = null; return; }
    op.name = op.kind === 'in' ? op.name || name() : cards.get(op.room); let way; try { way = t.find(op.room); } catch { op = null; return; } op.way = way.map((q) => q.id); if (op.kind === 'out') cards.delete(op.room); go('ask');
  }
  function onward() {
    const ph = op.phase;
    if (ph === 'ask' || ph === 'walk') { if (op.at < op.way.length - 1) { op.at++; return go('walk'); } if (op.kind === 'ask') { events.push(['soft', .25]); return go('see'); } op.work = op.kind === 'in' ? t.insert(op.room, op.name) : t.remove(op.room); if (!op.work) { op = null; return touch(); } op.stage = 0; return go(op.work.stages[0].name); }
    if (ph === 'see' || ph === 'ok') { op = null; return touch(); }
    if (ph === 'log') { t.logLands(); hand(); if (sync) return go('page'); t.empty(); return finish(); }
    if (ph === 'page') { landing(); if (down) return; if (t.waiting.length) return go('page'); if (version > 1) t.empty(); return finish(); }
    if (op.stage < op.work.stages.length - 1) { op.stage++; const s = op.work.stages[op.stage].name; if (s === 'crack') events.push(['step', .55]); return go(s); }
    /* the pages are ready. Now they have to get to a safe place */
    op.stage = null; writes.push(version ? op.work.changed.length * (version > 1 ? 2 : 1) : 0); if (writes.length > 24) writes.shift(); t.begin(op.work); if (!version) return finish(); if (version > 1) { t.pack(); packet = 'w' + op.id; return go('log'); } hand(); go('page');
  }
  const hand = () => { t.hand(); for (const w of t.waiting) w.k ||= ++serial; back = clock + .9; };
  const finish = () => { if (version) t.done(); if (op.kind === 'in') { cards.set(op.room, op.name); events.push(['soft', .4]); } go('ok'); };
  /* one page arrives in the file. This is the moment for a hand on the plug */
  function landing() { const w = t.waiting[0]; t.land(); seal[w.id] = w.k; touch(); if (armed === 'plug' && t.waiting.length) crash('power', {}, { arrived: 1, of: t.waiting.length + 1 }); }

  /* a page that is half new and half old: is there a difference in the second half? */
  const torn = () => { const w = t.waiting[0], old = t.disk[w.id]?.bytes, half = t.size >> 1; return !old || w.bytes.some((b, i) => i >= half && b !== old[i]); };

  /* ---------- breaking it ---------- */
  live.kill = () => { harm = 'kill'; crash('program'); };
  live.plug = () => arm('plug'); live.tear = () => arm('tear'); live.floor = () => arm('floor');
  function arm(what) { harm = what; live.result = null; lost = []; if (!version && what !== 'floor') return crash('power'); armed = what; }
  /* the hand on the plug does not wait for luck: as soon as the desk is free, a guest comes for whom a page has to crack.
     When no page is full, some guests check in before. For half a page, somebody comes who fits */
  function forced() {
    const crack = armed === 'plug', free = (l) => freeIn(l).length - 1 - (crack ? live.lines - l.keys.length : 0), l = leaves().filter((q) => free(q) >= 0 && (crack || q.keys.length < live.lines)).sort((x, y) => y.keys.length - x.keys.length); let q = l[0]; if (!q) return { id: ids++ };
    while (crack && q.keys.length < live.lines) { checkIn(pick(freeIn(q)), name()); q = leaves().find((x) => x.id === q.id); } return { id: ids++, kind: 'in', room: pick(freeIn(q)) };
  }
  function crash(kind, cut = {}, more = {}) {
    const of = t.changed.length || op?.work?.changed.length || 0; before = { cards: new Map(cards), kind, busy: op?.phase, of, page: t.waiting[0]?.id, list: (op?.work?.changed || []).map((p) => ({ id: p.id, n: p.keys.length, sign: !isLeaf(p) })), ...more }; op = null; armed = null; live.result = null; list = null; rush = [];
    if (kind === 'power') t.cut(cut); else t.kill(); down = kind; events.push(['off']); touch();
  }
  /* start again. Then everybody who had a card is looked up in the book that is there now */
  live.restart = () => {
    const was = before, half = shot(t).disk, old = { ...seal }, got = t.open(), gone = [...was.cards].filter(([r, n]) => { try { return t.get(r) !== n; } catch { return true; } }).sort(), way = version ? [...t.check().used] : [];
    for (const id of got.again) seal[id] = ++serial; reading = { t: 0, all: version > 1 ? 1.5 : 1.1, way: version === 3 || gone.length ? way : way.slice(0, 1), again: got.again, half, old, log: got.again.length ? got.again : null };
    reading.result = { harm, kind: was.kind, had: was.cards.size, broken: gone.length, again: got.again.length, arrived: was.arrived || 0, of: was.of, page: was.page, half: !!was.half, packet: !!was.packet, torn: got.torn, error: got.error, version };
    lost = gone; for (const [r] of gone) cards.delete(r); down = before = asked = null; touch(); return reading.result;
  };
  /* the wing closes: a list from page to page, and then everybody on the list moves out */
  function wing() { const r = t.range(...WING); armed = null; list = { t: 0, i: -1, way: r.way.map((p) => p.id), pages: r.pages, records: r.records, at: 0 }; touch(); }
  function moveOut() {
    const all = [...cards.keys()].filter((r) => r >= WING[0] && r <= WING[1]), told = new Set(list.records.map((q) => q[0])), left = all.filter((r) => !told.has(r)), free = t.free.length; for (const r of told) { commit(t.remove(r)); cards.delete(r); }
    closed = clock + REMEMBER; const empty = leaves().filter((l) => !l.keys.length && l.id !== ROOT).map((l) => l.id); lost = left.map((r) => [r, cards.get(r)]);
    live.result = { harm: 'floor', broken: left.length, moved: told.size, stay: empty.length, empty, free: t.free.length - free, version }; list = null; shown = 0; events.push(['result', live.result]); touch();
  }

  /* ---------- the visitor's own hand: a guest leaves, or somebody gets a free line ---------- */
  live.can = (what) => { const [k, x] = String(what).split(':'); return !live.busy && !rush.length && (k === 'out' ? cards.has(x) : k === 'in' && leaves().some((l) => String(l.id) === x && freeIn(l).length > 0)); };
  live.press = (what) => { if (!live.can(what)) return; const [k, x] = String(what).split(':'), l = k === 'in' && leaves().find((q) => String(q.id) === x); queue.unshift({ id: ids++, kind: k, room: k === 'out' ? x : pick(freeIn(l)) }); touch(); };
  /* another page size: the same guests in a new book */
  live.changed = (id) => { if (id !== 'lines' || t.size === sizeFor(live.lines) || live.busy) return; op = null; rush = []; fill([...cards]); };

  /* ---------- the clock: dt is seconds of the visitor ---------- */
  live.tick = (dt) => {
    clock += dt; shown += dt; if (live.result && shown > REMEMBER) { live.result = null; lost = []; touch(); } if (down) return;
    if (reading) { if ((reading.t += dt) > reading.all) { live.result = reading.result; reading = null; shown = 0; events.push(['result', live.result]); if (live.result.broken) { rush = version ? null : lost.map((q) => [...q]); back = clock + 3.4; } touch(); } return; }
    if (list) { list.t += dt; const i = Math.floor((list.t - list.way.length * LAST.walk) / .42); if (i !== list.i) { list.i = i; touch(); if (i >= 0 && i < list.pages.length) events.push(['soft', .3]); } if (i > list.pages.length + 1) moveOut(); return; }
    while (clock > next) { next += -Math.log(1 - random() * .98) / (live.rate * SLOW ** -1); if (queue.length < 40) { queue.push({ id: ids++ }); if (queue.length < 6) touch(); } }
    /* after a loss: the hotel writes a new book, with everybody who is left. In v0 all of them have to come once more */
    if (rush === null) { if (clock > back) { rush = [...cards]; cards = new Map(); fresh(); } return; }
    if (rush.length) { if (clock > back) { back = clock + .1; checkIn(...rush.shift()); } return; }
    if (!sync && version > 1 && t.waiting.length && clock > back) { back = clock + .8; if (armed === 'tear' && torn()) { crash('power', { arrived: (w, i) => (i ? 0 : t.size >> 1) }, { half: true }); return; } landing(); if (down) return; }
    if (!op) { if (armed === 'floor') return wing(); if (armed) { if (sync || !t.waiting.length) begin(forced()); return; } if (!queue.length) return; begin(queue.shift()); return; }
    /* the hand is on the plug: in the middle of a page, or of a packet */
    if (armed === 'tear' && op.left < op.all * .5 && ((op.phase === 'page' && torn()) || (op.phase === 'log' && random() < .06))) { const packet = op.phase === 'log'; return crash('power', packet ? { log: t.logNow.length >> 1 } : { arrived: (w, i) => (i ? 0 : t.size >> 1) }, { half: !packet, packet }); }
    if ((op.left -= dt) <= 0) onward();
  };
  live.events = () => { const l = events; events = []; return l; };
  Object.defineProperties(live, { ids: { get: () => ids }, cards: { get: () => cards }, queue: { get: () => queue }, tree: { get: () => t }, down: { get: () => down }, busy: { get: () => !!(down || reading || armed || list) } });
  /* [what stands there, is it bad], in the order of lab.meters */
  live.meters = () => { const w = writes.length ? mean(writes) : 0; return [[String(queue.length), queue.length > 9], [!version ? 'none' : w ? `${w.toFixed(1)} pages` : 'none yet', false], [!version ? 'no file' : `${t.count}${version === 3 && t.free.length ? `, ${t.free.length} free` : ''}`, false]]; };

  /* ---------- the picture ---------- */
  live.view = (room) => {
    const st = op && op.stage !== undefined && op.stage !== null ? op.work.stages[op.stage] : null; pic ||= shot(t, st, down && !version ? { levels: [] } : {}); const o = { quick: true, ms: 280, press: !live.busy, who: (r, n) => 'g' + r + n, seal, power: down === 'power' ? 0 : 1, crash: !!down, dark: 'No power', gone: lost, places: 10, enter: 'fade' };
    if (down === 'program') o.stopped = true;
    if (op) {
      o.way = op.way.slice(0, op.at + 1); o.asks = 'q' + op.id; o.source = { [op.room]: 'q' + op.id }; if (op.phase === 'walk') o.at = op.way[op.at]; if (op.phase === 'see') { o.at = op.way.at(-1); o.line = op.room; } if (['put', 'full', 'crack', 'up'].includes(op.phase)) o.line = op.room; if (st?.up && op.phase === 'up') o.signs = [st.up]; if (['log', 'page', 'ok'].includes(op.phase)) o.way = [];
      o.desk = { k: 'q' + op.id, say: op.kind === 'ask' ? (op.phase === 'see' ? `${op.room} ${op.name}` : `${op.room}?`) : op.phase === 'ok' ? 'OK' : `${op.room}, ${op.kind === 'in' ? 'please' : 'bye'}`, tone: op.phase === 'see' ? 'gold' : 'plain' };
    }
    if (version) { const w = t.waiting; o.riding = (sync ? (op?.phase === 'page' ? w.slice(0, 1) : []) : w.filter((q, i) => !w.some((q2, j) => j > i && q2.id === q.id))).map((q) => ({ id: q.id, k: q.k, n: q.page.keys.length, sign: !isLeaf(q.page) })); o.fly = LAST.page * 1000; }
    if (version > 1) {
      if (op?.phase === 'log' || op?.phase === 'page') o.log = { list: op.work.changed.map((p) => ({ id: p.id, n: p.keys.length, sign: !isLeaf(p) })), solid: op.phase === 'page', ms: LAST.log * 1000 };
      else if (down && t.logNow.length) { const l = t.packet(); o.log = l ? { list: l.map((q) => entry(q.id)), solid: true } : { list: before.list.slice(0, Math.ceil(before.list.length / 2)), solid: true, torn: .5 }; } else if (reading?.log && reading.t < reading.all * .8) o.log = { list: reading.log.map(entry), solid: true, focus: true }; if (o.log) o.log.name = packet;
    }
    if (reading) { o.way = reading.way; o.walk = true; if (reading.again.length) { o.writes = reading.again.map((id, i) => ({ id, k: seal[id], was: reading.old[id] ?? '', old: reading.half[id], from: 'l' + packet + i })); o.fly = 620; } }
    if (list) { const i = Math.min(list.i, list.pages.length - 1); o.way = list.way.slice(0, Math.max(1, Math.floor(list.t / LAST.walk) + 1)); o.lines = list.records.map((q) => q[0]).filter((r) => { const k = list.pages.findIndex((id) => t.look(id)?.keys.includes(r)); return k <= i; }); o.scan = list.pages.slice(1, Math.max(0, i) + 1).map((id, j) => [list.pages[j], id]); }
    if (live.result?.harm === 'floor') { if (shown < 7) o.focus = live.result.empty; o.hurt = lost.map((q) => q[0]); o.goneName = 'Not on the list'; } o.queue = down ? [] : queue.slice(0, room.narrow ? 2 : 4).map((p) => 'q' + p.id); o.more = down ? 0 : Math.max(0, queue.length - o.queue.length);
    return book(pic, o)(room);
  };
  const entry = (id) => { const p = t.look(id); return { id, n: p ? p.keys.length : 0, sign: !!p && !isLeaf(p) }; };

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    const is = (text, ...acts) => ({ text, acts });
    if (reading) return is(reading.again.length ? 'It starts again. The packet in the log is whole, so all its pages are written once more.' : version > 1 ? 'It starts again, and looks into the log first.' : version ? 'It starts again, and reads the pages from the file.' : 'It starts again, with an empty book.');
    if (down) {
      const n = before.cards.size, text = `${down !== 'power' ? 'The program is stopped, and its memory is gone.' : before.half ? `The power failed in the middle of page ${before.page}. Half of it is new, and half is old.` : before.packet ? 'The power failed while the packet was on its way.' : before.arrived ? `The power failed. ${before.arrived} of ${before.of} pages had arrived in the file.` : 'The power is gone, and so is the memory.'} ${n} guests have a card.`; if (!guessing || !n) return is(text, ['Start it again', live.restart]);
      const say = (i) => () => { const r = live.restart(), ok = i === (!r.broken ? 0 : r.broken < r.had ? 1 : 2); asked = ok ? 'Right.' : 'Not this time.'; events.push([ok ? 'yes' : 'no']); };
      return { text: `${text} **How many of them are missing in the book?**`, ask: true, acts: [['Nobody', say(0)], ['Some of them', say(1)], ['All of them', say(2)]] };
    }
    if (list) return is(`Rooms ${WING[0]} to ${WING[1]} will be painted. The list goes from page to page, and everybody on it moves out.`);
    if (armed) return is(armed === 'plug' ? 'The hand is on the plug. It waits for a crack, and for the first page that arrives.' : armed === 'tear' ? 'The hand is on the plug. It waits for the middle of a write.' : `Rooms ${WING[0]} to ${WING[1]} will be painted. The guest at the desk is first.`);
    if (live.result) { const v = verdict(live.result); return { text: (asked ? `**${asked}** ` : '') + v.text, bad: v.bad, acts: v.go && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [] }; }
    if (queue.length > 9) return is('**The queue grows.** The tree serves one guest after the other, and every write takes its time.');
    return is(`${!version ? 'The whole book is in memory.' : version === 1 ? 'Every page that changes goes to its place in the file.' : version === 2 ? 'Every change goes into the log first, and then to its places.' : 'As v2, but pages with few guests move together.'} **Press a free line to check somebody in,** or a guest to check out.`);
  };
  return live;
}

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => (r.none ? null : r.harm === 'floor' && !r.broken ? [String(r.stay), r.stay > 0, some(r.stay, 'empty page')] : [String(r.broken), r.broken > 0, some(r.broken, 'lost guest')]);

/* what an event did, in words: { text, bad, go } */
export function verdict(r) {
  const n = some(r.broken, 'guest'), are = r.broken === 1 ? 'is' : 'are';
  if (r.harm === 'floor') {
    if (r.broken) return { text: `**${n} ${r.broken === 1 ? 'was' : 'were'} not on the list.** Everybody else has left, and nobody told ${r.broken === 1 ? 'this one' : 'them'}. But the desk finds ${r.broken === 1 ? 'the guest' : 'each of them'}.`, bad: true };
    if (r.version === 3) return { text: `**No page stays empty.** ${some(r.moved, 'guest')} left, the others moved together, and ${r.free ? `${some(r.free, 'place')} in the file ${r.free === 1 ? 'is' : 'are'} free` : 'the tree got smaller'}.` };
    return r.stay ? { text: `**${some(r.stay, 'page')} ${r.stay === 1 ? 'is' : 'are'} empty, and ${r.stay === 1 ? 'stays' : 'stay'}.** ${some(r.moved, 'guest')} left, but no other page can have ${r.stay === 1 ? 'its place' : 'their places'}.`, bad: true, go: 3 } : { text: `**No page is empty this time.** ${some(r.moved, 'guest')} left, and somebody stayed on each page.` };
  }
  if (!r.version) return r.broken ? { text: `**${n} ${are} gone.** All of the book was in memory. Everybody has to check in once more.`, bad: true, go: 1 } : { text: 'Nobody had a card yet, so nobody is missing.' };
  if (r.broken) return { text: `**${n} ${are} gone.** ${r.half ? `The checksum of page ${r.page} is wrong, and nobody can read it any more.` : r.version === 1 ? 'They stood on a page that never arrived, and the old page was cut already.' : 'The log was empty already, and the pages had not arrived.'} The hotel starts a new book.`, bad: true, go: r.version === 1 ? 2 : null };
  if (r.packet) return { text: '**Nobody is gone.** Half a packet was in the log, and its seal was broken. So the restart threw it away, and the file was never touched.' };
  if (r.again) return { text: `**Nobody is gone.** ${r.half ? `Page ${r.page} was half new and half old.` : `${r.arrived} of ${r.of} pages had arrived.`} The log had all of them, so ${r.again === 1 ? 'the page was' : `all ${r.again} were`} written once more.` };
  return { text: `**Nobody is gone.** ${r.kind === 'program' ? 'The pages are in the file, and the file stays.' : 'Every page had arrived.'}` };
}
