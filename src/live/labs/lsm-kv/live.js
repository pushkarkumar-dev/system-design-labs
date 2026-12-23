/* The store under traffic, for "Break it" and the missions. The store is the real one of the page (store.js): which files a
   question opens, what a merge writes and what somebody hears is what it does. Only the times are settings. They are below,
   and time runs 100 times slower than in a real machine, so that one file after the other can be seen.

   As in the server of the lab, one request is served at a time, and a merge makes everybody wait. */
import { createStore } from './store.js';
import { CUSTOMERS, NAMES, STRANGERS, lines, plan, say, sheet, strip } from './sheet.js';

export const OPEN = 1, SLOW = 100;                              // ms of the machine for one file, times slower
const READ = .12, PUT = .1, WRITE = .2, PATIENCE = 44;          // ms: a record of the log, a record that comes in, a record in a new file, how long somebody waits
const FIRST = 54, REMEMBER = 14, READING = 1100;                // customers at the start; on the clock of the visitor: seconds a result stays, ms to read the log
const points = (n) => `${n} point${+n === 1 ? '' : 's'}`, some = (n, one, many = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`, mean = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0), LETTERS = 'abcdefghijklmnopqrstuvwxyz';

/* size, merge, bits: the dials. how: what a mission changed in the code (see createStore). same: the machine before the version switch was moved */
export function createLive({ version = 1, rate = 300, size = 6, merge = 4, bits = 10, how = {}, same = null, random = Math.random } = {}) {
  const live = { version, rate, size, merge, bits, result: null }, pick = (l) => l[Math.floor(random() * l.length)], gain = () => String(1 + Math.floor(random() * 98));
  let store, history = [], truth = new Map(), t = 0, next = 0, ids = 0, queue = [], job = null;                   // every write so far, what everybody was told, the line, the request that is served
  let left = [], looks = [], opened = [], harm = null, later = false, guess = false, asked = null, shown = 0, events = [], broke = null, clock = 0;

  function shuffled(l) { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  /* the whole history again, for another version or another setting */
  function build() { store = createStore({ version, keys: live.size, mergeAt: live.merge, bits: live.bits, ...how }); for (const [id, key, value] of history) { store.ids = id; store.write(key, value); } store.ids = history.length; later = false; if (job) { if (job.p && !job.p.written) queue.unshift(job.p); else if (job.p) truth.set(job.p.key, job.p.value); /* it is written, only the OK was still missing */ job = null; } }
  const person = (key, kind, more) => ({ id: ids++, key, kind, since: t, value: kind === 'put' ? gain() : null, ...more });
  if (same) { history = same.history; truth = same.truth; ids = same.ids; queue = same.line().filter((p) => !p.harm).map((p) => ({ ...p, since: 0 })); } else for (const [i, key] of shuffled(CUSTOMERS).slice(0, FIRST).entries()) { const value = gain(); history.push([i, key, value]); truth.set(key, value); }
  build();

  /* ---------- one request after the other ---------- */
  const leave = (p, state, says) => { left.push({ ...p, state, says, t: 0 }); if (p.harm && harm) { harm.open--; if (state === 'gone') harm[says ? 'wrong' : 'late']++; } else if (state === 'gone' && says) events.push(['result', { harm: null, broken: 1, wrong: 1, key: p.key, value: p.told }]); };
  function start(p) {
    if (p.kind !== 'ask') { job = { p, what: 'put', t: 0, ms: PUT }; return; }
    const got = store.get(p.key), at = store.log.length; job = { p, what: 'ask', got, t: 0, ms: version ? Math.max(.25, got.opened * OPEN + .12) : Math.max(.3, got.read * READ), at };
  }
  function done() {
    const { p, what } = job; if (what === 'ask') {
      const { got } = job, right = got.value === (truth.get(p.key) ?? null); opened.push(version ? got.opened : 0); if (opened.length > 24) opened.shift(); if (p.harm && harm) { harm.files += got.opened; harm.read += got.read; } p.told = got.value;
      looks.push({ ...job, fade: 1 }); if (looks.length > 5) looks.shift(); leave(p, right ? 'ok' : 'gone', got.value === null ? 'not here' : got.value); events.push(right ? ['soft', .25] : ['no']); job = null; return;
    }
    if (what === 'put') { const id = store.ids, r = store.insert(store.append(p.key, p.value)); history.push([id, p.key, p.value]); p.written = true; if (p.kind === 'del' && harm) harm.stone = id; if (store.full()) { job = { p, what: 'flush', t: 0, ms: WRITE * store.memtable.size, list: store.sorted(), n: (store.files[0]?.last ?? 0) + 1 }; return; } }
    if (what === 'flush') { store.save(); store.clear(); events.push(['step', .25]); }
    if (what === 'merge') { store.merge(job.plan); broke = { keys: job.plan.gone.slice(0, 18).map((r) => `r${r.id}`), until: clock + .1 }; events.push(['step', .5]); if (harm) { harm.merges++; harm.big = Math.max(harm.big, job.plan.file.records.length); } }
    if (what !== 'put' && store.due()) { const plan = store.plan(store.due()); job = { p, what: 'merge', t: 0, ms: WRITE * plan.file.records.length, plan }; return; }
    truth.set(p.key, p.value); leave(p, 'ok', null); job = null;
  }
  function arrive() {
    if (harm) return feed(); while (t > next) { next = Math.max(next, t - 5) - Math.log(1 - random() * .98) * 1000 / live.rate; if (queue.length > 90) continue; const ask = random() < .5; queue.push(ask ? person(random() < .12 ? pick(STRANGERS) : pick(CUSTOMERS), 'ask') : person(pick(CUSTOMERS), 'put')); }
  }
  function step(ms) {
    if (harm?.phase === 'down') return; t += ms; arrive(); if (harm?.phase === 'door') return; for (let i = queue.length - 1; i >= 0; i--) if (t - queue[i].since > PATIENCE) leave(queue.splice(i, 1)[0], 'gone', null);
    for (let rest = ms; rest > 1e-9;) { if (!job) { if (!queue.length) break; start(queue.shift()); } const d = Math.min(rest, job.ms - job.t); job.t += d; rest -= d; if (harm?.id === 'kill' && harm.phase === 'armed' && (!version || (job.what === 'flush' && job.t > job.ms * .55))) return crash(); if (job.t >= job.ms - 1e-9) done(); if (harm?.phase === 'back' && !harm.open) return over(); }
    if (harm?.phase === 'run' && !harm.open) over();
  }

  /* ---------- breaking it ---------- */
  const begin = (id, more) => { harm = { id, phase: 'door', open: 0, late: 0, wrong: 0, files: 0, read: 0, merges: 0, big: 0, wait: .8, ...more }; live.result = null; asked = null; }, crowd = (l) => { for (const p of queue) left.push({ ...p, state: 'wait', t: .2 }); harm.open = harm.of = l.length; queue = l; };
  live.ask = () => { begin('ask'); crowd(shuffled([...truth.keys()].filter((k) => truth.get(k) !== null)).slice(0, 24).map((k) => person(k, 'ask', { harm: true }))); };
  live.strangers = () => { begin('strangers'); crowd(shuffled([...STRANGERS, ...STRANGERS, ...STRANGERS]).slice(0, 24).map((k) => person(k, 'ask', { harm: true }))); };
  live.rush = () => { begin('rush'); crowd(shuffled(CUSTOMERS).slice(0, 60).map((k) => person(k, 'put', { harm: true }))); };
  live.kill = () => { begin('kill', { phase: 'armed' }); };
  /* somebody whose newest record lies as deep as possible */
  live.remove = () => {
    const deep = version ? store.files.findLast((f) => f.records.some((r) => store.get(r.key).r === r && r.value !== null))?.records.filter((r) => store.get(r.key).r === r && r.value !== null) : store.log.filter((r) => r.value !== null && store.get(r.key).r === r).slice(0, 6), r = pick(deep?.length ? deep : [...store.memtable.values()].filter((x) => x.value !== null));
    begin('remove', { phase: 'bye', key: r.key, old: r.value, deep: r.id }); for (const q of queue) left.push({ ...q, state: 'wait', t: .2 }); queue = [person(r.key, 'del')];
  };
  /* what comes during a harm: writes until the memtable is full, or until the tombstone has been merged once */
  function feed() {
    if (queue.length || job) return; const others = () => { let k = pick(CUSTOMERS); while (k === harm.key || store.memtable.has(k)) k = pick(CUSTOMERS); return k; };
    if (harm.id === 'kill' && harm.phase === 'armed') { queue.push(person(others(), 'put')); return; } if (harm.phase !== 'bye') return;
    const f = store.files.find((x) => x.records.some((r) => r.id === harm.stone)), far = harm.stone !== undefined && (!version ? store.log.length > harm.stone + 6 : !store.memtable.has(harm.key) && (version === 1 || !f || store.size(f) > 1)); if (!far) { queue.push(person(others(), 'put')); return; } harm.phase = 'door'; harm.wait = .5; crowd([person(harm.key, 'ask', { harm: true })]);
  }
  const go = (g = null) => { harm.guess = g; harm.phase = harm.id === 'remove' ? 'back' : 'run'; for (const p of queue) p.since = Math.max(p.since, p.harm ? t : 0); };
  function crash() { const list = job?.list || []; harm.phase = 'down'; harm.memory = store.memtable.size; harm.half = version ? { k: `${job.n}-${job.n}`, first: job.n, last: job.n, records: list.slice(0, Math.ceil(list.length / 2)), half: true } : null; harm.gone = [...store.memtable.values()].map((r) => `r${r.id}`); if (job?.p) { if (job.p.written) { harm.maybe = job.p.key; history.at(-1)[3] = 'killed'; } queue.unshift(job.p); job.p.written = false; } store.kill(); job = null; events.push(['off']); }
  function restart(g = null) { harm.guess = g; harm.phase = 'reading'; harm.t = 0; store.open(); }
  function over() {
    const h = harm; if (h.id === 'kill') { for (const [key, value] of truth) if (key !== h.maybe && store.get(key).value !== value) h.wrong++; }
    const r = live.result = { harm: h.id, broken: h.late + h.wrong, late: h.late, wrong: h.wrong, of: h.of, files: h.files, read: h.read, merges: h.merges, big: h.big, key: h.key, old: h.old, deep: h.deep, stone: h.stone, memory: h.memory, records: store.log.length };
    const kind = h.id === 'kill' || h.id === 'remove' ? (r.broken ? 1 : 0) : !r.broken ? 0 : r.broken < r.of / 2 ? 1 : 2; if (h.guess !== null && h.guess !== undefined) { asked = h.guess === kind; events.push([asked ? 'yes' : 'no']); } harm = null; shown = 0; next = t + 1; events.push(['result', r]); if (later) build();
  }

  /* ---------- the clock: dt is seconds of the visitor ---------- */
  live.tick = (dt) => {
    clock += dt; if (broke && clock > broke.until) broke = null; for (const p of left) p.t += dt; left = left.filter((p) => p.t < (p.state === 'gone' ? 1.5 : .8)); for (const l of looks) l.fade -= dt * 2.6; looks = looks.filter((l) => l.fade > 0);
    shown += dt; if (live.result && shown > REMEMBER) live.result = null; if (harm?.phase === 'down') return; if (harm?.phase === 'reading') { if ((harm.t += dt * 1000) > READING) over(); return; }
    if (harm?.phase === 'door') { if (!guess && (harm.wait -= dt) < 0) go(); return; } for (let ms = dt * 1000 / SLOW; ms > 1e-9; ms -= .1) step(Math.min(ms, .1));
  };
  live.events = () => { const l = events; events = []; return l; };
  live.line = () => [...(job?.p && !job.p.written ? [job.p] : []), ...queue];
  live.changed = (id) => { if (id === 'rate') return; if (harm) later = true; else build(); };
  Object.defineProperties(live, { busy: { get: () => !!harm }, history: { get: () => history }, truth: { get: () => (job?.p?.written ? new Map(truth).set(job.p.key, job.p.value) : truth) }, ids: { get: () => ids }, store: { get: () => store }, phase: { get: () => harm?.phase }, working: { get: () => !!job || !!harm || queue.length > 0 } });
  /* a letter in the picture: somebody with this name asks. Nobody whose name begins with Q, X or Y was ever here */
  live.can = (what) => version > 0 && !harm && what.startsWith('ask:'); live.press = (what) => { const c = what.slice(4); queue.unshift(person(pick(NAMES.filter((n) => n[0] === c)), 'ask')); live.result = null; };

  /* [what stands there, is it bad], in the order of lab.meters */
  live.meters = () => { const n = queue.length + (job ? 1 : 0), o = mean(opened), w = store.written / Math.max(1, store.saved); return [[String(n), n > 12], [!version ? 'the whole log' : opened.length ? o.toFixed(1) : 'none yet', version > 0 && o > 2.5], [!version ? 'only the log' : `${w.toFixed(1)} times`, w > 3.4]]; };

  /* ---------- the picture ---------- */
  /* how deep the light is: a file that is opened takes a while, a card that says no takes almost nothing */
  function depth(j, at, p) { let rest = j.t, y = p.names + .1; for (const q of j.got.path) { const [a, h] = q.at === 'memtable' ? p.mem : at[q.at] || at.old || [y, .1], ms = q.open ? OPEN : .02; if (rest <= 0) break; y = a + h * Math.min(1, rest / ms); rest -= ms; } return y; }
  const small = (p) => Math.min(1, p.t < .12 ? 1 : 1 - (p.t - (p.state === 'gone' ? .9 : .25)) / .5);
  live.view = (room) => {
    if (!version) return flat(room); const p = plan(room.narrow), s = lines(store), down = harm?.phase === 'down', px = room.H / p.H, most = Math.max(6, Math.floor((p.end - p.files) * px / 7.4)); let rows = s.files;
    if (job?.what === 'flush') rows = [{ k: `${job.n}-${job.n}`, first: job.n, last: job.n, records: job.list.slice(0, Math.ceil(job.list.length * job.t / job.ms)), half: true }, ...rows]; if (down && harm.half) rows = [harm.half, ...rows];
    let sweep = null; if (job?.what === 'merge') { const { file, count } = job.plan, k = job.t / job.ms, n = Math.round(file.records.length * k); rows = [{ ...file, records: file.records.slice(0, n), half: true, filter: null }, ...rows]; sweep = { k, from: 0, to: count }; }
    if (rows.length > most) { const hidden = rows.length - most + 1; rows = [...rows.slice(0, most - 1), { k: 'old', first: 1, last: 1, records: [], older: hidden }]; }
    const v = sheet(s, { names: NAMES, room, rows }), mid = (key) => v.X(key) + v.cw / 2; v.quick = true; v.floor = p.mem[0] + p.mem[1] + (p.log[0] - p.mem[0] - p.mem[1]) * .45; v.guide = { x0: p.x0, w: (p.x1 - p.x0) / 26, n: 26, top: p.files, end: p.end }; v.letters = { x0: p.x0, w: (p.x1 - p.x0) / 26, y: p.names, on: {} };
    if (down) { const m = v.trays.find((x) => x.k === 'mem'); m.off = true; v.crash = harm.gone; } if (broke) v.crash = broke.keys; if (harm?.phase === 'reading') for (const b of v.bricks) if (b.k[0] === 'r' && s.memtable.some((r) => `r${r.id}` === b.k)) b.from = 'l' + b.k.slice(1);
    if (sweep) { const x = p.x0 + (p.x1 - p.x0) * sweep.k, top = v.at[rows[0].k], end = v.at[rows[Math.min(rows.length - 1, sweep.to)].k]; v.sweep = { x, y0: top[0], y1: end[0] + end[1] }; }
    /* where the old record of a deleted key lies, and its tombstone */
    const h = harm?.id === 'remove' ? harm : live.result?.harm === 'remove' ? live.result : null; if (h) v.marks = [[h.deep, points(h.old), 'dark'], [h.stone, 'tombstone', 'plain']].filter(([id]) => v.bricks.some((b) => b.k === `r${id}`)).map(([id, text, tone]) => ({ k: 'm' + text, to: `r${id}`, text, tone, side: mid(h.key) > 9 ? 'left' : 'right' }));
    v.looks = [...looks, ...(job?.what === 'ask' ? [job] : [])].map((j) => ({ x: v.X(j.p.key), w: v.cw, from: p.names + .1, to: depth(j, v.at, p), a: j.fade ?? 1, live: true })); if (job?.what === 'ask') { v.said = Object.fromEntries(job.got.path.map((q) => [`f${q.at}`, q.maybe ? 'maybe' : 'no'])); }
    for (const j of looks) if (j.got.r) { const b = v.bricks.find((x) => x.k === `r${j.got.r.id}`); if (b) { b.focus = j.fade > .4; b.dim = false; } }
    people(v, room, p, mid); return v;
  };
  /* the crowd: above their letter, in rows of three */
  function people(v, room, p, mid) {
    const stack = new Map(), here = [...left.map((q) => [q, q.state, small(q)]), ...(job?.p ? [[job.p, 'now', 1]] : []), ...queue.map((q) => [q, 'wait', 1])], wide = (p.x1 - p.x0) / 26; v.crowd = here.map(([q, state, a]) => { const c = LETTERS.indexOf(q.key[0]), n = stack.get(c) || 0; stack.set(c, n + 1); return { x: p.x0 + (c + .5) * wide + [0, -.34, .34][n % 3] * wide, y: p.names - .36, up: Math.min(3, Math.floor(n / 3)) + (state === 'ok' ? q.t * .9 : 0), kind: q.kind, state, a }; }); v.crowdSize = 1.2;
    const last = left.findLast((q) => q.kind === 'ask' && q.says); if (last && left.filter((q) => q.harm).length < 2 && !(harm?.of > 1)) v.labels.push({ k: `s${last.id}`, at: [Math.min(p.x1 - .9, mid(last.key) + .3), .4], text: `${say(last.key)}: ${last.says}`, plate: last.state === 'gone' ? 'bad' : 'plain', align: 'left' });
  }
  /* v0: there are no columns. Everybody stands in one line, and the light reads the log from the first record to the last */
  function flat(room) {
    const log = store.log, cap = room.narrow ? 200 : 360, cut = Math.max(0, Math.ceil((log.length - cap) / 40) * 40), list = log.slice(cut), per = (room.narrow ? [10, 14, 20] : [12, 20, 30])[list.length > 180 ? 2 : list.length > 72 ? 1 : 0], v = strip(list, { room, per, top: 2.5, end: 7.05, most: .9 }); v.quick = true; v.floor = 2.1;
    const line = [...(job?.p ? [[job.p, 'now', 1]] : []), ...queue.map((q) => [q, 'wait', 1])], gap = room.narrow ? .62 : .42, most = Math.floor(9.2 / gap); v.crowdSize = 1.5; line.forEach(([q], i) => { q.spot = Math.min(i, most); }); v.crowd = [...left.map((q) => ({ x: .9 + (q.spot || 0) * gap, y: 1.75, up: q.state === 'ok' ? q.t * 1.8 : 0, kind: q.kind, state: q.state, a: small(q) })), ...line.slice(0, most).map(([q, state, a], i) => ({ x: .9 + i * gap, y: 1.75, up: 0, kind: q.kind, state, a }))];
    if (line.length > most) v.labels.push({ k: 'more', at: [.9 + most * gap + .1, 1.7], text: `and ${line.length - most} more`, align: 'left' }); const j = job?.what === 'ask' ? job : looks.at(-1); if (cut) v.labels.push({ k: 'cut', at: [.5, 2.36], text: `${cut} older records before these`, align: 'left', tone: 'dim' });
    if (j) { const i = j.got.read * Math.min(1, j.t / j.ms) - cut; v.scan = { id: 'live', now: Math.max(0, i), hits: list.flatMap((r, n) => (r.key === j.p.key ? [n] : [])), a: j.fade ?? 1 }; v.labels.push({ k: 'who', at: [.6, .66], text: `${say(j.p.key)} asks`, align: 'left' }); } if (harm?.phase === 'reading') v.scan = { id: 'open', now: list.length * Math.min(1, harm.t / READING / .85), hits: [], a: 1 };
    const n = Math.round(j && j === job ? j.got.read * Math.min(1, j.t / j.ms) : j ? j.got.read : 0); v.count = { text: 'records read', value: n }; return v;
  }

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    guess = guessing; const is = (text, ...acts) => ({ text, acts }), n = queue.length + (job ? 1 : 0), three = ['Nobody', 'Some of them', 'Most of them'];
    if (harm) {
      const { id, phase } = harm, who = harm.key ? say(harm.key) : ''; if (phase === 'door' || phase === 'down') {
        const text = id === 'ask' ? `${harm.of} people ask at the same moment, and the store takes them one by one.` : id === 'strangers' ? `${harm.of} strangers ask at the same moment. Their names begin with Q, X and Y, and nobody like that was ever here.` : id === 'rush' ? `${harm.of} people get new points at the same moment, and the store takes them one by one.` : id === 'remove' ? `The tombstone of ${who} went down with the others. Now ${who} asks again.` : version ? `Killed in the middle of a flush. File ${harm.half.first} is only half there, and the ${some(harm.memory, 'record')} in memory are gone.` : 'The program is killed. v0 keeps nothing in memory, so only the log is left.';
        if (phase === 'down') return guessing && version ? { text: `${text} **What is lost?**`, ask: true, acts: [['Nothing', () => restart(0)], ['Some records', () => restart(1)]] } : is(text, ['Start it again', () => restart()]);
        if (!guessing) return is(text); const f = id === 'remove' ? [['Not here', () => go(0)], [points(harm.old), () => go(1)]] : three.map((w, i) => [w, () => go(i)]); return { text: `${text} **${id === 'remove' ? 'What is the answer?' : 'Who goes away without an answer?'}**`, ask: true, acts: f };
      }
      if (phase === 'reading') return is('It starts again: half a file is thrown away, and the log is read from the start.'); if (phase === 'armed') return is('The hand is on the switch. It waits until the memtable goes to the disk.'); if (phase === 'bye') return is(`${who} leaves the shop, and a tombstone goes in. The others go on, until ${version > 1 ? 'the tombstone comes to a merge.' : 'it lies on the disk.'}`);
      if (phase === 'back') return is(`${who} asks again. The light goes down to the first brick that it meets.`);
      return is(id === 'rush' && version > 1 ? 'One after the other, and **during a merge nobody is served.** Who waits too long goes away.' : 'One after the other. Who waits too long goes away.');
    }
    if (live.result) { const v = verdict(live.result, version, how); return { text: (asked === null ? '' : asked ? '**Right.** ' : '**Not this time.** ') + v.text, bad: v.bad, acts: v.go && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [] }; }
    if (!version) return n > 9 && !task ? is(`Every question reads all ${store.log.length} records of the log, and **the line grows.**`, ['Try v1', () => to(1)]) : is(`Every question reads the whole log, ${store.log.length} records now. **Each new record makes the next question slower.**`);
    if (version === 2 && job?.what === 'merge') return is(`**Everybody waits.** The store writes ${some(job.plan.file.records.length, 'record')} into one new file.`, ...(task ? [] : [['Try v3', () => to(3)]]));
    if (version === 1) return n > 9 && !task ? is(`Nobody knows which of the ${store.files.length} files has a key, and **the line grows.**`, ['Try v2', () => to(2)]) : is('A question opens one file after the other, until a brick is there. **Press a letter,** and somebody with that name asks.');
    return is(version === 2 ? 'Every file has its card, and most questions open one file. **Press a letter,** or wait for the next big merge.' : 'The same cards as in v2, but only files of the same size are merged. **Press a letter,** and somebody asks.');
  };
  return live;
}

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => [String(r.broken), r.broken > 0, r.broken ? `${r.broken} without a right answer` : 'Everybody got the right answer'];

/* what came out, in words: { text, bad, go } */
export function verdict(r, version) {
  const who = r.key ? say(r.key) : '', each = (r.files / Math.max(1, r.of - r.late)).toFixed(1);
  if (!r.harm) return { text: `**${who} hears "${r.value === null ? 'not here' : r.value}", and that is wrong.**`, bad: true };
  if (r.harm === 'remove') return r.broken ? { text: `**${who} is back, with ${points(r.old)}.** The tombstone is gone, but an older file still has the old record.`, bad: true } : { text: `**${who} is not here any more.** ${!version ? 'The tombstone is the newest record in the log.' : version === 1 ? 'The tombstone lies above the old record, so it is met first.' : version === 2 ? 'The merge took all files, and removed the tombstone together with the old record.' : 'The merge kept the tombstone, because an older file may still have the old record.'}` };
  if (r.harm === 'kill') return r.broken ? { text: `**${some(r.broken, 'person has', 'people have')} lost their points.** They were in memory, and nowhere else.`, bad: true } : { text: `**Nothing is lost.** ${version ? 'The log still had every record from memory. It is emptied only when the new file is complete.' : 'Every record was in the log before its writer heard OK.'}` };
  if (r.wrong) return { text: `**${some(r.wrong, 'person', 'people')} heard "not here", and that is wrong.** Their points are in one of the files.`, bad: true };
  const lost = `**${r.late} of ${r.of} went away without an answer.**`, all = '**Everybody got an answer.**';
  if (r.harm === 'rush') return r.late ? { text: `${lost} The store merged ${some(r.merges, 'time')}, up to ${r.big} records at once, and everybody waited.`, bad: true, go: version === 2 ? 3 : null } : { text: `${all} ${version < 2 ? 'Without merges, writing is quick. Reading pays for it.' : `The store merged ${some(r.merges, 'time')}, but mostly small files.`}` };
  if (!version) return r.late ? { text: `${lost} Every question read all ${r.records} records of the log.`, bad: true, go: 1 } : { text: `${all} The log is still short.` };
  if (version === 1) return r.late ? { text: `${lost} ${r.harm === 'ask' ? `A question opened ${each} files on average, one after the other.` : `To say no, the store has to open every file, ${each} of them on average.`}`, bad: true, go: 2 } : { text: `${all} There are only a few files yet.` };
  return r.late ? { text: `${lost} The cards said maybe too often: ${each} files for each question.`, bad: true } : { text: `${all} ${r.harm === 'ask' ? `${r.of} questions opened ${some(r.files, 'file')}.` : `The cards said no, and ${r.files ? `only ${some(r.files, 'file')} had` : 'not one file had'} to be opened.`}` };
}
