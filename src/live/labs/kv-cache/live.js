/* The café under traffic, for "Break it" and the missions. People ask the app and the website for a price. A program asks its
   cache first, and the database when the cache has no answer. Now and then Ana changes a price on the website.
   The caches are the ones of the page (shelf.js), so what they answer and what a restart brings back is theirs. The times
   are settings, and they are below. */
import { createCache } from './shelf.js';
import { DISHES, MENU, dishes, say, sheet } from './sheet.js';

const WAY = .35, DB = .6, PATIENCE = 4, ROOM = 24;          // seconds: to the cache and back, one question to the database, how long somebody waits. ROOM: things that fit into the memory
const CHANGE = 9, DOWN = 1.6, OFFER = 4, OFF = 8, REMEMBER = 14;
const WEIGHT = [9, 7, 6, 5, 4, 3, 2, 2, 1, 1, 1, 1];       // how often each dish is asked for: soup most
const some = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`, other = (p) => ((+p === 9 ? 1 : Math.floor(+p)) + 0.5 + (String(p).endsWith('50') ? .25 : 0)).toFixed(2);

export function createLive({ version = 1, rate = 4, places = 6, good = 20, how = {}, same = null, random = Math.random } = {}) {
  const live = { version, rate, places, good, result: null };
  let now = 0, next = .2, change = CHANGE, ids = 0, db = { ...MENU }, a, w, queue = [], wait = [], serving = null, harm = null, guess = false, asked = null, shown = 0, events = [];
  let robot = 0, robotLeft = 0, dead = 0, wrongs = 0, queries = [], falls = [], seenFallen = 0, froms = null, fromsFor = 0, said = null, bad = null, answered = [], back = [];
  const make = () => createCache({ version, places: live.places, ...how });
  const caches = () => (version ? [a] : [a, w]), ofSide = (side) => (side === 'web' ? w : a);
  const put = (cache, key, secs = live.good) => cache.run(['SET', key, db[key], 'EX', String(Math.round(secs))], Math.round(now * 1000));
  const ms = () => Math.round(now * 1000);
  function build(before) {
    a = make(); w = version ? a : make(); seenFallen = 0; falls = [];
    for (const key of (before || ['bread', 'tea', 'cake', 'soup']).slice(0, version > 1 ? live.places : ROOM)) { put(a, key); if (!version) put(w, key); }
  }
  if (same) { const s = same.state(); db = s.db; now = s.now; ids = s.ids; build(s.keys); } else build();

  const pick = () => { let r = random() * WEIGHT.reduce((x, y) => x + y, 0); for (let i = 0; i < 12; i++) if ((r -= WEIGHT[i]) < 0) return DISHES[i]; return 'soup'; };
  const person = (key, side, more) => ({ id: ids++, key, side, stage: 'go', t: 0, ...more });

  /* ---------- one person: to the cache, maybe to the database, and back ---------- */
  function lookUp(p) {
    const cache = ofSide(p.side), value = dead > 0 || harm?.phase === 'down' ? null : cache.run(['GET', p.key], ms());
    if (value === null) { p.stage = 'db'; p.since = now; wait.push(p); return; }
    answer(p, value, false);
  }
  function answer(p, value, fromDb) {
    const right = value === db[p.key]; p.stage = 'back'; p.t = 0; p.value = value; p.wrong = !right; p.fromDb = fromDb;
    if (!right) { wrongs++; bad = { id: p.id, key: p.key, value, t: 0, side: p.side }; }
    if (p.harm && harm) { harm.open--; if (!right) harm.wrong++; }
    back.push({ ...p });
  }
  function leave(p) { p.stage = 'gone'; p.t = 0; events.push(['no']); if (p.harm && harm) { harm.open--; harm.gone++; } answered.push(p); }
  function database(dt) {
    for (let i = wait.length - 1; i >= 0; i--) if (now - wait[i].since > PATIENCE) leave(wait.splice(i, 1)[0]);
    if (!serving && wait.length) serving = { p: wait.shift(), t: 0 };
    if (!serving || (serving.t += dt) < DB) return;
    const { p } = serving; serving = null; queries.push(now);
    if (dead <= 0 && harm?.phase !== 'down') { const cache = ofSide(p.side); put(cache, p.key); spill(); }
    answer(p, db[p.key], true);
  }
  /* what had to go over the edge since the last look */
  function spill() { for (const cache of caches()) for (; seenFallen < cache.fallen.length; seenFallen++) { const d = cache.fallen[seenFallen]; falls.push({ id: ids++, key: d.key, t: 0 }); events.push(['step', .3]); } if (falls.length > 3) falls = falls.slice(-3); }
  /* v0 and v1: no limit, so the memory can run out */
  function full() {
    for (const cache of caches()) if (version < 2 && dead <= 0 && cache.size > ROOM) { dead = 2.2; cache.kill(); robot = 0; events.push(['off']); if (harm?.id === 'robot') harm.burst = true; }
  }

  /* Ana changes a price: the database first, then the website throws its copy away. When the server is off, that does not arrive */
  function reprice(key, value = other(db[key])) { db[key] = value; if (dead <= 0 && harm?.phase !== 'down') w.run(['DEL', key], ms()); said = { key, value, t: 0 }; }

  /* ---------- breaking it ---------- */
  const begin = (id, more) => { harm = { id, phase: 'door', wait: .9, open: 0, of: 0, wrong: 0, gone: 0, ...more }; live.result = null; asked = null; bad = null; queue = []; wait = []; serving = null; dead = 0; };
  const crowd = (keys, side = () => 'app') => { harm.of += keys.length; harm.open += keys.length; keys.forEach((key, i) => queue.push(person(key, side(i), { harm: true, t: -i * .07 }))); };
  const onShelf = () => a.list(ms()).filter((d) => !d.over && MENU[d.key]).map((d) => d.key);
  /* two dishes on the shelf: the soup, and the one that was written down last */
  const two = () => { const there = onShelf(), first = there.includes('soup') ? 'soup' : there[0] || 'soup', written = (a.lines.findLast((l) => l.words[0] === 'SET' && l.words[1] !== first && there.includes(l.words[1])) || { words: [] }).words[1]; return [first, written || there.find((k) => k !== first) || 'bread']; };

  live.change = () => { begin('change'); harm.keys = two(); };
  live.robot = () => { begin('robot'); harm.wait = .5; };
  live.kill = () => { begin('kill'); harm.keys = onShelf(); };
  live.offer = () => { begin('offer'); db.soup = '2.25'; for (const cache of caches()) put(cache, 'soup', OFFER); said = { key: 'soup', value: '2.25', t: 0, offer: true }; harm.wait = 1.4; };
  live.stale = () => { begin('stale'); const there = onShelf(); harm.keys = there.slice(0, 2); while (harm.keys.length < 2) harm.keys.push(DISHES.find((k) => !harm.keys.includes(k))); };

  function go(g = null) {
    harm.guess = g; const { id } = harm;
    if (id === 'change') { for (const k of harm.keys) reprice(k); harm.phase = 'run'; crowd(Array(6).fill(harm.keys[0]), (i) => (i % 3 === 2 ? 'web' : 'app')); return; }
    if (id === 'robot') { harm.phase = 'run'; robotLeft = 30; return; }
    harm.phase = 'down'; harm.t = 0; for (const cache of caches()) cache.kill(); events.push(['off']);
  }
  function restart() {
    const { id } = harm;
    if (id === 'offer') { now += OFF; db.soup = MENU.soup; said = { key: 'soup', value: MENU.soup, t: 0 }; }
    if (id === 'stale') for (const k of harm.keys) reprice(k);
    harm.phase = 'run';
    froms = {}; for (const cache of caches()) { cache.open(ms()); for (const d of cache.list(ms())) { const l = cache.lines.findLast((x) => x.words[0] === 'SET' && x.words[1] === d.key); if (l) froms[d.key] = `l${l.id}`; } } fromsFor = .4; seenFallen = a.fallen.length;
    if (id === 'offer') crowd(['soup', 'soup', 'soup', 'soup']);
    else if (id === 'stale') crowd([0, 1, 2, 3, 4, 5].map((i) => harm.keys[i % 2]));
    else {                                              // what was on the shelf, and what the restart brought back
      const all = [...new Set([...harm.keys, ...onShelf()])], usual = all.length ? all : ['soup', 'bread', 'tea']; crowd(Array.from({ length: Math.max(12, usual.length) }, (_, i) => usual[i % usual.length]));
    }
  }
  function over() {
    const h = harm, broken = h.wrong + h.gone;
    const r = live.result = { harm: h.id, broken, wrong: h.wrong, gone: h.gone, of: h.of, burst: !!h.burst, keys: h.keys };
    const kind = !r.broken ? 0 : r.broken < r.of / 2 ? 1 : 2; if (h.guess !== null && h.guess !== undefined) { asked = h.guess === kind; events.push([asked ? 'yes' : 'no']); }
    harm = null; shown = 0; change = CHANGE; next = .6; events.push(['result', r]);
  }

  /* ---------- the clock: dt is seconds of the visitor ---------- */
  function step(dt) {
    now += dt; if (dead > 0 && (dead -= dt) <= 0) for (const cache of caches()) cache.open(ms());
    if (harm?.phase === 'door') { if (!guess && (harm.wait -= dt) < 0) go(); return; }
    if (harm?.phase === 'down') { if ((harm.t += dt) > DOWN) restart(); return; }
    if (!harm && (change -= dt) < 0) { change = CHANGE; const there = onShelf(); if (there.length) reprice(there[Math.floor(random() * there.length)]); }
    /* who arrives */
    if ((!harm || (harm.id === 'robot' && harm.phase === 'run' && robotLeft > 0)) && (next -= dt) < 0) { next = -Math.log(1 - random() * .98) / live.rate; if (queue.length + wait.length < 40) { const side = random() < .22 ? 'web' : 'app'; const p = person(pick(), side, harm ? { harm: true } : {}); if (harm) { harm.of++; harm.open++; } queue.push(p); } }
    if (harm?.id === 'robot' && robotLeft > 0 && (robot -= dt) < 0) { robot = .11; robotLeft--; if (dead <= 0) { a.run(['SET', `#${30 - robotLeft}`, 'x', 'EX', String(live.good)], ms()); spill(); full(); } }
    for (let i = queue.length - 1; i >= 0; i--) { const p = queue[i]; if ((p.t += dt) >= WAY) { queue.splice(i, 1); p.t = 0; lookUp(p); } }
    for (const p of answered) p.t += dt; answered = answered.filter((p) => p.t < 1);
    database(dt); full();
    if (harm?.phase === 'run' && !harm.open && !(harm.id === 'robot' && robotLeft > 0)) over();
  }
  live.tick = (dt) => {
    for (let t = 0; t < dt - 1e-9; t += 1 / 60) step(Math.min(1 / 60, dt - t));
    for (const f of falls) f.t += dt; falls = falls.filter((f) => f.t < 1.1); queries = queries.filter((q) => now - q < 10);
    if (said && (said.t += dt) > 3) said = null; if (bad && (bad.t += dt) > 2.2) bad = null; if (fromsFor > 0 && (fromsFor -= dt) <= 0) froms = null;
    for (const p of back) p.t += dt; back = back.filter((p) => p.t < WAY);
    shown += dt; if (live.result && shown > REMEMBER) live.result = null;
  };
  live.events = () => { const l = events; events = []; return l; };
  live.state = () => ({ db, now, ids, keys: onShelf() });
  live.changed = (id) => { if (id === 'places') for (const cache of caches()) { cache.limit(live.places, ms()); spill(); } };
  Object.defineProperties(live, { busy: { get: () => !!harm }, phase: { get: () => harm?.phase } });
  live.can = (what) => !harm && what.startsWith('dish:');
  live.press = (what) => { queue.push(person(what.slice(5), 'app')); live.result = null; };

  const kept = () => caches().reduce((n, c) => n + c.size, 0);
  live.meters = () => [[`${queries.length} in 10 s`, queries.length > 14], [version > 1 ? `${kept()} of ${live.places}` : String(kept()), version < 2 && kept() > ROOM * .7], [String(wrongs), wrongs > 0]];

  /* ---------- the picture ---------- */
  live.view = (room) => {
    const off = harm?.phase === 'down' || dead > 0;
    const shelf = (id, cache, name, short) => ({ id, list: off ? [] : dishes(cache, ms()), n: live.places, name: off ? (harm ? 'The server is off' : 'Out of memory') : name, short: off ? 'Off' : short, dead: off, from: froms });
    const shelves = version ? [shelf('c', a, version > 1 ? `The cache has ${live.places} places` : 'One cache, a program of its own', 'The cache')] : [shelf('a', a, 'The app\'s own shelf', 'App shelf'), shelf('w', w, 'The website\'s own shelf', 'Web shelf')];
    const at = (side) => (version ? 'shelf-c' : side === 'web' ? 'shelf-w' : 'shelf-a');
    const sends = [];
    for (const p of queue) if (p.t > 0) sends.push({ k: `q${p.id}`, from: p.side === 'web' ? 'own' : 'ask', to: p.side, t: Math.min(1, p.t / WAY) });
    if (serving) sends.push({ k: `d${serving.p.id}`, from: serving.p.side, to: 'db', t: Math.min(1, serving.t / DB * 2) });
    if (serving && serving.t > DB / 2) sends.push({ k: `e${serving.p.id}`, from: 'db', to: serving.p.side, t: (serving.t / DB - .5) * 2, tone: 'back' });
    for (const p of back) sends.push({ k: `b${p.id}`, from: p.fromDb ? p.side : at(p.side), to: p.fromDb ? (p.side === 'web' ? 'own' : 'ask') : p.side, t: Math.min(1, p.t / WAY), tone: p.wrong ? 'fail' : 'back', text: p.wrong ? p.value : undefined });
    const jam = [...answered.map((p) => ({ state: 'gone', at: p.spot || 0, up: p.t * .8, a: Math.min(1, (1 - p.t) * 2) })), ...(serving ? [{ state: 'now' }] : []), ...wait.map(() => ({ state: 'wait' }))];
    wait.forEach((p, i) => { p.spot = i + 1; });
    const focus = new Set(); for (const p of back) if (!p.fromDb) focus.add(`${version ? 'c' : p.side === 'web' ? 'w' : 'a'}:${p.key}`);
    const marks = [];
    if (bad) marks.push({ k: 'bad', to: bad.side === 'web' ? 'own' : 'ask', text: `${say(bad.key)} ${bad.value}?`, tone: 'bad', side: 'top' });
    const owner = { name: 'Ana', says: said && !(bad && bad.side === 'web') ? `${say(said.key)} ${said.value}` : null };
    const v = sheet({ version, now: ms(), seconds: true, shelves, strip: version > 2 ? a.lines.slice(-6) : null, asker: { name: 'Guests' }, owner, db: { act: serving ? 1 : .1, hot: wait.length > 5 ? 1 : 0 }, app: { act: queue.length ? .8 : .2 }, web: { act: said ? 1 : .15 }, sends, jam, marks, focus, fall: falls.map((f) => ({ id: f.id, key: f.key })), press: !harm, printing: version > 2 && a.lines.length && said }, room);
    v.quick = true; return v;
  };

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    guess = guessing; const is = (text, ...acts) => ({ text, acts });
    if (harm) {
      const { id, phase, keys } = harm;
      if (phase === 'door') {
        const text = id === 'change' ? `Ana gives the ${keys[0]} and the ${keys[1]} a new price, and six people ask for the ${keys[0]}.`
          : id === 'robot' ? 'A robot reads 30 things that nobody else wants. Every answer goes into the cache.'
          : id === 'kill' ? (version ? 'The cache server is killed and started again. Then twelve people ask at once.' : 'Both programs are killed and started again. Then twelve people ask at once.')
          : id === 'offer' ? 'Soup is 2.25 for four seconds. Then the server goes off, and comes back when the offer is over.'
          : `The server goes off. While it is off, Ana changes the ${keys[0]} and the ${keys[1]}.`;
        if (!guessing) return is(text);
        return { text: `${text} **Who gets a wrong price, or none?**`, ask: true, acts: ['Nobody', 'Some', 'Most of them'].map((t, i) => [t, () => go(i)]) };
      }
      if (phase === 'down') return is(id === 'offer' ? 'The server is off. The offer runs out in the meantime.' : id === 'stale' ? 'The server is off. Ana changes two prices, and her delete does not arrive.' : 'The server is off. Its memory is empty.');
      if (dead > 0) return { text: '**The memory is full, and the program died.** Every question goes to the database now.', bad: true, acts: [] };
      return is(id === 'robot' ? 'The robot reads and reads. Watch what has to go, and who has to wait.' : version > 2 && id !== 'change' ? 'The strip is read again, line by line. Then the people ask.' : 'The people ask. The database answers one question at a time.');
    }
    if (live.result) { const v = verdict(live.result, version); return { text: (asked === null ? '' : asked ? '**Right.** ' : '**Not this time.** ') + v.text, bad: v.bad, acts: v.go && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [] }; }
    if (dead > 0) return { text: '**The memory is full, and the program died.** It starts again with nothing.', bad: true, acts: task ? [] : [['Try v2', () => to(2)]] };
    if (!version) return bad && !task ? { text: `**${say(bad.key)} ${bad.value} is an old price.** The other program keeps its own copy.`, bad: true, acts: [['Try v1', () => to(1)]] } : is('Each program asks its own shelf first, and the database when the shelf has no answer.');
    if (version === 1) return is('One cache for both programs. A change at the website reaches the app at once.');
    return is(version === 2 ? 'The shelf has an edge. **Press a dish,** and somebody asks for it. What is used stays.' : 'Every change goes onto the strip. **Press a dish,** and somebody asks for it.');
  };
  return live;
}

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => [String(r.broken), r.broken > 0, r.broken ? `${r.broken} without a right price` : 'Everybody got the right price'];

/* what came out, in words: { text, bad, go } */
export function verdict(r, version) {
  const late = some(r.gone, 'person', 'people') + ' gave up in the line for the database';
  if (r.harm === 'change') return r.wrong ? { text: `**${some(r.wrong, 'person', 'people')} heard an old price.** The other program still had its own copy.`, bad: true, go: version ? null : 1 } : { text: r.gone ? `**No old price,** but ${late}.` : '**Everybody heard the new price.** The website threw the old copy out of the one cache.' };
  if (r.harm === 'robot') return r.burst ? { text: `**The memory ran full and the program died.** ${r.gone ? `${some(r.gone, 'person', 'people')} gave up.` : 'Everything on the shelf was lost.'}`, bad: true, go: 2 } : r.broken ? { text: `**The robot pushed good dishes over the edge,** and ${late}.`, bad: true } : { text: version > 1 ? '**The shelf never grew past its edge.** What people ask for came back to the front.' : '**Everybody got an answer this time.** The memory did not run full.' };
  if (r.harm === 'kill') return r.wrong ? { text: `**${some(r.wrong, 'answer was', 'answers were')} an old price from the strip.** The strip brought back what should be gone.`, bad: true } : r.gone ? { text: `**${r.gone} of ${r.of} gave up.** The cache was empty, and all of them went to the database at once.`, bad: true, go: version < 3 ? 3 : null } : { text: '**Warm at once.** The strip brought the dishes back, and nobody had to wait.' };
  if (r.harm === 'offer') return r.wrong ? { text: `**${some(r.wrong, 'person', 'people')} got soup at half price after the offer.** It came back with its time still to run.`, bad: true } : { text: version > 2 ? '**The offer stayed over.** The strip says until when, and that time has passed.' : '**The offer is over, and nobody got it.** The cache came back empty.' };
  return r.wrong ? { text: `**${some(r.wrong, 'person', 'people')} heard an old price from the strip.** It never heard of the change.`, bad: true } : { text: r.gone ? `**No old price,** but ${late}.` : '**Everybody heard the new price.** The empty cache had to ask the database.' };
}
