/* Nia's club at work: she asks the same kinds of questions again and again, and new members join. What the store answers
   comes from docs.js, so a wrong name or a lost member is counted and not assumed. How fast the questions come is a
   setting of this simulation. */
import { club, createStore, member, shape } from './docs.js';
import { card, n, tabs, wallOf, words } from './story.js';

const LISTS = { both: ['active', 'city'], city: ['city'], all: ['active', 'age', 'city', 'name'], none: [] };
const TURNS = ['city', 'both', 'id'], QUESTION = { city: { city: 'Lima' }, both: { active: true, city: 'Lima' }, active: { active: true } };
const one = (count, word, many = word + 's') => `${n(count)} ${count === 1 ? word : many}`;
/* a member with many hobbies: a long document */
const long = (id) => ({ ...member(id), hobbies: ['chess', 'bikes', 'bread', 'jazz', 'maps', 'kites', 'tennis', 'singing', 'clay', 'stars'] });
const rosa = (id) => ({ _id: id, name: 'Rosa', city: 'Quito', active: true });

export function createLive({ version = 0, share = 3, ix = 'both', ask = 'turns', how = {}, same = null } = {}) {
  const live = { version, share, ix, ask, how, result: null };
  let store, shapes, now = null, turn = same?.turn || 0, wait = false, harm = null, told = null, guess = null, events = [], save = null, open = null, runs = 0, clock = 0;

  function build() {
    store = createStore(version, how); store.fill(club(1000, live.share)); for (const f of LISTS[live.ix]) store.createIndex(f);
    shapes = wallOf(store); save = null; open = null;
  }
  build();

  function put(kind, filter = QUESTION[kind]) {
    if (kind === 'id') filter = { _id: [388, 731, 1, 2][runs % 4] };
    let r, lists = null;
    if (kind === 'id') r = store.fetch(filter._id); else {
      r = store.find(filter);
      const fit = Object.keys(filter).sort().filter((f) => store.indexed.includes(f));
      if (version === 3 && fit.length > 1) lists = fit.map((f) => ({ field: f, n: store.list(f, filter[f]).length }));
    }
    now = { kind, filter, ...r, lists, t: 0, run: `q${++runs}`, wrong: kind === 'id' ? [] : r.found.filter((id) => Object.entries(filter).some(([f, v]) => store.get(id)[f] !== v)) };
    events.push([r.read.length > 100 && r.found.length < 20 ? 'no' : 'soft', .4]); return now;
  }
  function join() {
    if (store.size >= 1032) build();
    const id = store.nextId(), doc = { ...member(id), city: ['Cairo', 'Oslo', 'Paris', 'Rome'][id % 4], age: 20 + (id % 40), active: id % 2 === 0 };
    const written = store.save(doc); shapes = wallOf(store); save = { id, doc, written, t: 0 }; now = null; events.push(['step']);
  }
  const next = () => { if (live.ask !== 'turns') return put(live.ask); put(TURNS[turn++ % TURNS.length]); return now; };

  /* ---------- breaking it ---------- */
  function start(id) { build(); live.result = null; told = null; guess = 'open'; now = null; harm = { id, t: 0, step: 0, ready: false, broken: 0, rosa: false, flags: {} }; events.push(['step']); }
  for (const id of ['restart', 'move', 'tear']) live[id] = () => start(id);
  const off = () => { harm.off = true; now = null; events.push(['off']); };
  const back = () => { store.restart(); shapes = wallOf(store); harm.off = false; harm.torn = null; harm.back = (harm.back || 0) + 1; events.push([store.size && !store.dead ? 'yes' : 'no']); };
  const gone = (ids) => ids.filter((i) => !store.get(i)).length;
  const PLAN = {
    restart: [
      [.2, () => off()],
      [.3, () => { harm.ready = true; }],
      [1.6, () => back()],
      [2.8, () => put('city')],
      [5.6, () => { harm.broken = 1000 - Math.min(1000, store.size); harm.done = true; }],
    ],
    move: [
      [.2, () => { const ana = store.get(1); harm.from = ana.city; harm.to = ana.city === 'Lima' ? 'Rome' : 'Lima'; const written = store.save({ ...ana, city: harm.to }); shapes = wallOf(store); save = { id: 1, doc: store.get(1), written, t: 0, moved: true }; events.push(['step']); }],
      [.9, () => { harm.ready = true; }],
      [1.9, () => { save = null; put('city', { city: harm.from }); }],
      [4.6, () => { harm.broken = now.wrong.length; harm.done = true; }],
    ],
    tear: [
      [.2, () => { const doc = long(store.nextId()); harm.torn = doc._id; store.tear(doc, .4); events.push(['step']); }],
      [1.3, () => off()],
      [1.4, () => { harm.ready = true; }],
      [2.6, () => back()],
      [3.6, () => { const doc = rosa(store.nextId()); harm.id2 = doc._id; store.save(doc); harm.rosa = !!store.get(doc._id); shapes = wallOf(store); save = { id: doc._id, doc: store.get(doc._id), written: [], t: 0 }; events.push(['hit']); }],
      [5.4, () => { save = null; off(); }],
      [6.6, () => back()],
      [8, () => { harm.broken = !store.version || store.dead ? 1001 : gone([harm.id2]); harm.done = true; }],
    ],
  };
  function breaking(dt) {
    harm.t += dt; const plan = PLAN[harm.id];
    /* the question holds the story still */
    if (harm.ready && guess === 'open' && wait) { harm.t -= dt; return; }
    while (harm.step < plan.length && harm.t >= plan[harm.step][0]) { plan[harm.step++][1](); if (harm.ready && guess === 'open' && wait) return; }
    if (harm.ready && guess === 'open') guess = null;
    if (harm.done) {
      live.result = { harm: harm.id, broken: harm.broken, lost: harm.id === 'tear' && harm.broken && store.size ? [harm.id2] : [], truth: harm.id === 'restart' ? (store.size ? 'all' : 'none') : harm.id === 'move' ? (now.wrong.length ? 'yes' : 'no') : harm.broken ? 'no' : 'yes', dead: store.dead };
      if (typeof guess === 'string' && guess !== 'open') told = guess === live.result.truth;
      harm = null; guess = null; clock = 0; events.push(['result', live.result]);
    }
  }
  live.tick = (dt) => {
    clock += dt; if (now) now.t += dt; if (save) save.t += dt; if (open) { open.t += dt; if (open.t > 6) open = null; }
    if (harm) return breaking(dt);
    if (live.result) { if (clock > 9) { live.result = null; build(); now = null; } return; }
    if (save) { if (save.t > 1.8) { save = null; next(); } return; }
    if (!now) return next();
    if (now.t > (now.read.length > 100 ? 4 : 3.2)) { if (runs % 2 === 0) join(); else next(); }
  };
  live.events = () => { const l = events; events = []; return l; };
  live.can = (id) => !harm && typeof id === 'number' && !!store.get(id);
  live.press = (id) => { if (live.can(id)) open = { id, t: 0 }; };
  live.changed = (what) => { if (harm) return; live.result = null; build(); now = null; if (what !== 'ask') turn = 0; next(); };
  Object.defineProperties(live, { busy: { get: () => !!harm }, turn: { get: () => turn } });
  live.meters = () => {
    const written = save ? save.written.length : null;
    return [[now ? n(now.read.length) : 'none yet', !!now && now.read.length >= 100 && now.found.length < 20], [now ? n(now.found.length) : 'none yet', !!now?.wrong.length], [String(written ?? (version > 1 ? LISTS[live.ix].length : 0)), false]];
  };

  /* ---------- the picture ---------- */
  live.view = () => {
    const base = { quick: true, shapes, stone: version > 0, gone: !store.size };
    const q = (text) => ({ who: 'Nia', text });
    const filter = now?.kind === 'id' ? null : now?.filter;
    const lists = store.indexed, regs = (flash) => (version > 1 && lists.length ? lists.map((f) => tabs(store, f, { pick: filter?.[f] !== undefined && (now.index === f) ? filter[f] : undefined, flash: flash?.[f], only: lists.length > 2 ? 4 : undefined })) : undefined);
    if (open && store.get(open.id)) return { ...base, cards: [card(store.get(open.id), { bytes: version > 0 })], hot: [open.id], q: q(now ? (now.filter._id ? `number ${now.filter._id}` : words(now.filter)) : 'my club') };
    if (harm?.off) return { ...base, shapes: version ? shapes : new Uint8Array(shapes.length).fill(255), gone: !version, torn: harm.torn, flag: harm.id === 'tear' && harm.torn ? 'half a document at the end' : 'the program is off', flagBad: true, jolt: 1 };
    if (save) return { ...base, registers: regs(save.doc), fresh: save.moved ? [] : [save.id], hot: [save.id], marks: [{ id: save.id, text: save.doc.name }], threads: save.moved && version > 1 && store.indexed.includes('city') ? { field: 'city', v: save.doc.city, ids: [save.id] } : undefined, flag: harm?.id === 'tear' ? 'Rosa: saved, OK' : save.moved ? `Ana: now in ${save.doc.city}` : `${save.doc.name} joins, ${one(save.written.length, 'list')} written`, torn: harm?.torn };
    /* after a loss the wall shows where it was */
    const r = live.result;
    if (r?.broken && r.harm !== 'move') return { ...base, lost: r.lost, marks: r.lost?.map((id) => ({ id, text: 'Rosa: gone', bad: true })), flag: store.size ? 'Rosa is gone' : `${n(r.broken)} members are gone`, flagBad: true };
    if (!now) return { ...base, registers: regs(), q: q('my club'), torn: harm?.torn, flag: harm?.torn ? 'half a document at the end' : harm?.back ? 'the program is back' : undefined, flagBad: !!harm?.torn };
    const scales = now.lists && { a: { label: `${now.lists[0].field} = ${now.lists[0].field === 'active' ? 'yes' : now.filter[now.lists[0].field]}`, n: now.lists[0].n }, b: { label: `city = Lima`, n: now.lists[1].n }, win: now.t > .7 ? (now.index === now.lists[0].field ? 'a' : 'b') : undefined };
    const threads = version > 1 && now.index ? { field: scales ? 'scales' : now.index, v: scales ? (now.index === now.lists[0].field ? 'a' : 'b') : filter[now.index], ids: now.read } : undefined;
    const marks = [...now.wrong.slice(0, 2).map((id) => ({ id, text: `${store.get(id).name}: wrong`, bad: true }))];
    return {
      ...base, q: q(now.filter._id ? `number ${now.filter._id}` : words(now.filter)), run: now.run, read: now.read, found: now.found, wait: scales ? 800 : 0, ms: now.read.length > 12 ? 1800 : undefined,
      registers: scales ? undefined : regs(), scales: scales || undefined, threads, marks, bad: !!now.wrong.length,
      flag: now.wrong.length ? `Nia gets a wrong name` : undefined, flagBad: true, legend: !now.wrong.length,
    };
  };

  /* ---------- in words ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    const is = (s, ...acts) => ({ text: s, acts }); wait = guessing && !task;
    if (harm) {
      const h = harm, say = (v) => () => { guess = v; };
      const what = h.id === 'restart' ? (h.off ? 'The program **stops** and starts again.' : version || store.size ? `It read its file again. **${n(store.size)} members are there.**` : 'It starts again with an empty memory. **Nobody is there.**')
        : h.id === 'move' ? (now ? `Now Nia asks for **${h.from}**, where Ana lived before.` : `Ana moves from ${h.from} to **${h.to}**. The store saves her new document.`)
          : h.off ? (h.back ? 'The program starts again, a second time.' : 'The power fails in the middle of a save. **Half a document** is in the file.') : save ? 'Rosa joins next, and the store says **OK**.' : h.back ? 'It starts again and reads its file.' : 'A long document is being saved.';
      if (!h.ready || guess !== 'open' || !wait) return is(what);
      if (h.id === 'restart') return { text: `${what} **How many of the 1,000 members are there afterwards?**`, ask: true, acts: [['None', say('none')], ['About half', say('half')], ['All 1,000', say('all')]] };
      if (h.id === 'move') return { text: `${what} **Nia will ask for ${h.from}. Is Ana in that answer?**`, ask: true, acts: [['Yes', say('yes')], ['No', say('no')]] };
      return { text: `${what} Rosa joins next, then one more restart. **Is Rosa still there?**`, ask: true, acts: [['Yes', say('yes')], ['No', say('no')]] };
    }
    if (live.result) { const v = verdict(live.result, live); return { text: (told === null ? '' : told ? '**Right.** ' : '**Not this time.** ') + v.text, bad: v.bad, acts: v.go !== undefined && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [] }; }
    if (open) return is(`Tile ${n(open.id)}, opened. ${version ? 'These are its parts, as they stand in the file.' : 'These are its fields, held in memory.'}`);
    if (save) return is(`**${save.doc.name}** joins. ${version > 1 && LISTS[live.ix].length ? `${one(save.written.length, 'list')} of ${LISTS[live.ix].length} get the new number.` : version ? 'The document goes to the end of the file.' : 'The document goes into the memory.'}`);
    if (!now) return is('Nia runs a club with 1,000 members. **Press a tile to open it.**');
    const read = now.read.length, found = now.found.length, asked = now.filter._id ? `number ${now.filter._id}` : words(now.filter);
    if (now.wrong.length) return { text: `Nia asks ${asked}. **${one(now.wrong.length, 'name')} in the answer does not fit.** The list still has it.`, bad: true, acts: [] };
    if (now.t < .6) return is(`Nia asks **${asked}**. **Press a tile to open it.**`);
    if (now.kind === 'id') return is(`Number ${now.filter._id}: the store knows where it is. **One read, one found.**`);
    if (now.lists) return is(`Two lists fit: ${now.lists.map((l) => `${l.field} has ${n(l.n)}`).join(', ')}. v3 takes the shorter one. **Read ${n(read)}, found ${n(found)}.**`);
    if (!now.index) return is(`Nia asks ${asked}. No list helps, so every document is read. **Read ${n(read)}, found ${n(found)}.**`);
    if (read > 100 && found < read / 4) return { text: `The list on ${now.index} has half of everybody. **Read ${n(read)}, found ${n(found)}.**`, bad: true, acts: [] };
    if (read > 700) return { text: `The list on ${now.index} holds almost everybody. **Read ${n(read)}, found ${n(found)}.** It saves nothing.`, bad: true, acts: [] };
    return is(`The list on ${now.index} leads there. **Read ${n(read)}, found ${n(found)}.**`);
  };
  return live;
}

/* one field of the table */
export const cell = (r) => (r.broken ? [r.harm === 'move' ? `${r.broken} bad` : n(r.broken), true, r.harm === 'move' ? `${one(r.broken, 'name')} too many in the answer` : `${n(r.broken)} saved members are gone`] : ['0', false, 'Nothing is lost and nothing is wrong']);

export function verdict(r, { version: v }) {
  if (r.harm === 'restart') return r.broken ? { text: `**All ${n(r.broken)} are gone.** v0 keeps its documents in memory only.`, bad: true, go: 1 } : { text: '**All 1,000 are back.** The program read its file, and built its lists again.' };
  if (r.harm === 'move') return r.broken ? { text: '**Ana is still in the answer**, and she does not live there. Her number stayed under the old tab.', bad: true } : { text: `**Ana is not in it.** ${v > 1 ? 'The save took her number out of the old tab.' : 'v' + v + ' has no list, so it reads what each document says now.'}` };
  if (r.broken) return v ? { text: '**Rosa had an OK, and she is gone.** She was written behind half a document, and the reader stops there.', bad: true } : { text: `**${n(r.broken)} members are gone**, and Rosa with them. v0 keeps everything in memory only.`, bad: true, go: 1 };
  return { text: '**Rosa is there.** The half document was cut off, so she was written in a clean place.' };
}
