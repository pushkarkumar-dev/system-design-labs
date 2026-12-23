/* The train under traffic, for "Break it" and the missions. The four versions are those of windows.js: what is counted
   where, what is too late and what a crash takes away is counted, not assumed. `t`, `at` and `T` are seconds on the
   train, five of them for each second of the visitor. */
import { createArrival, createEventWindows, createWindows, createStore, createTable, createProcessor, trunc } from './windows.js';
import { clock, picture } from './picture.js';
import { cups, plate, result } from './story.js';

export const SPEED = 5;
const BEFORE = 150, EVERY = 3;        // seconds on the train that have passed when the visitor comes, seconds from one sale to the next
class Dead extends Error {}
const eq = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

/* how: what a mission changed (windows.js). same: the machine before the switch, whose sales are counted again */
export function createLive({ version = 1, lag = 5, size = '60', overlap = 'whole', how = {}, same = null, random = Math.random } = {}) {
  const live = { version, lag, size, overlap, result: null };
  let T = 0, k = 0, events = [], queue = [], heard = [], journal = [], sys = null, armed = null, watch = null, down = null, question = null, asked = null, quiet = null, pause = 0, wrong = 0, shown = 0, regrow = null;
  const settings = () => ({ size: +live.size, step: version > 1 && live.overlap === 'half' ? +live.size / 2 : +live.size, lag: +live.lag });

  /* ---------- the version that counts ---------- */
  function fresh() {
    const s = settings(), made = version === 0 ? createArrival(s.size) : version === 1 ? createEventWindows(s.size) : version === 2 ? createWindows(s, how) : null;
    sys = { s, made, lids: new Map(), rows: [], late: new Set(), line: [], waits: [], read: 0 };
    if (version === 3) { sys.store = createStore(); sys.table = createTable(); sys.processor = createProcessor(s, { slice: (a, b) => heard.slice(a, b) }, sys.store, sys.table, 4, how); }
  }
  function absorb(ended) {
    for (const r of ended) { if (sys.lids.has(r.start)) continue; sys.lids.set(r.start, { start: r.start, end: r.end, at: T }); sys.waits.push(Math.max(0, T - r.end)); events.push(['soft', .4]); }
    if (version < 3) sys.rows.push(...ended);
  }
  function climb(x) { const last = sys.line.length ? sys.line.at(-1)[0] : null; if (last === null) sys.line.push([Math.max(0, x), T]); else if (x > last) sys.line.push([last, T], [x, T]); if (sys.line.length > 260) sys.line.splice(0, 60); }
  function feed(e) {
    heard.push(e); journal.push(e);
    if (version === 3) return;
    const out = sys.made.add(e, e.at);
    if (out.late) { sys.late.add(e.id); wrong++; events.push(['no']); }
    if (version === 0 && trunc(e.at, sys.s.size) !== trunc(e.t, sys.s.size)) wrong++;
    absorb(out.ended);
    if (version === 2) climb(sys.made.watermark);
  }
  /* one step of the processor. With a crash armed it dies between writing a result and saving the plate */
  function work() {
    let ops = 0, out = null;
    const point = (p) => { if ((p === 'write' || p === 'save') && ++ops === 2 && armed?.harm === 'crash' && !armed.wait && sys.store.load().output.ended.length) throw new Dead(); };
    try { out = sys.processor.step(point); } catch (x) { if (!(x instanceof Dead)) throw x; absorb(sys.store.load().output.ended); armed = null; return die(); }
    if (!out.more) return;
    absorb(out.next.output.ended);
    for (const e of out.next.output.late) { sys.late.add(e.id); wrong++; events.push(['no']); }
    climb(out.next.newest - sys.s.lag);
  }
  const openWindows = () => (version === 3 ? sys.store.load().open : sys.made.sums.list());
  const rows = () => (version === 3 ? sys.table.rows : sys.rows);
  const startsOf = (t) => (version < 2 ? [trunc(t, sys.s.size)] : createWindows(sys.s).startsOf(t));
  /* the columns in which a sale is counted */
  function countedIn(id) { const all = [...rows(), ...openWindows(), ...(version === 3 ? sys.store.load().output.ended : [])]; return [...new Set(all.filter((r) => r.ids.includes(id)).map((r) => r.start))]; }
  const right = (e) => eq(countedIn(e.id), startsOf(e.t));

  /* ---------- the train ---------- */
  const soldAt = (n) => n * EVERY + 1.5 + (((n * 7919) % 11) / 11 - .5);
  function sell() {
    for (;;) {
      const t = soldAt(k);
      if (t > T) return;
      const e = { id: 's' + k, t, v: 1, at: t + .2 }; k++;
      if (quiet && t >= quiet.from && t < quiet.until) continue;
      if (watch?.harm === 'tunnel' && t >= watch.from && t < watch.exit) e.at = watch.exit;
      /* the slow one comes right behind a sale of the next minute that is at least 5 s newer: in v1 its lid is closed already, in v2
         the line has passed it, but not the end of its column */
      else if (watch?.harm === 'slow' && !watch.e && t >= watch.b - 8) { let n = k; while (soldAt(n) < Math.max(t + 5, watch.b)) n++; watch.e = e; e.at = soldAt(n) + .9; }
      else if (watch?.harm !== 'slow' && random() < .14) e.at = t + 5 + random() * 22;
      queue.push(e);
    }
  }
  function deliver() {
    queue.sort((a, b) => a.at - b.at || a.t - b.t);
    while (queue.length && queue[0].at <= T) {
      if (watch?.e === queue[0] && live.guess && !watch.asked) { watch.asked = true; question = 'slow'; return; }
      feed(queue.shift());
    }
  }

  /* ---------- breaking it ---------- */
  const finish = (r) => { live.result = { version, mutant: !!(how.oldIsLate || how.saveFirst), ...r }; shown = 0; watch = null; events.push(['result', live.result]); };
  const begin = (harm) => () => { live.result = null; asked = null; armed = { harm, wait: harm === 'crash' ? .5 : 0 }; };
  live.tunnel = begin('tunnel'); live.slow = begin('slow'); live.quiet = begin('quiet'); live.crash = begin('crash');
  function strike(dt) {
    const { harm } = armed, z = sys.s.size, phase = T % z, b = T - phase + z;
    if (harm === 'tunnel') { if (z - phase <= 30 && z - phase > 26) { armed = null; watch = { harm, from: T, exit: b + 6, b }; if (live.guess) question = 'tunnel'; events.push(['off']); } }
    else if (harm === 'slow') { if (z - phase > 8 && z - phase < 16) { armed = null; watch = { harm, b }; } }
    else if (harm === 'quiet') { if (phase >= z / 4 && phase < z / 2) { armed = null; queue = queue.filter((e) => e.at <= T); quiet = { from: T, b, until: b + 36 }; watch = { harm, b }; if (live.guess) question = 'quiet'; events.push(['off']); } }
    else if (armed.wait > 0) { if ((armed.wait -= dt) <= 0) { armed.wait = 0; if (live.guess) question = version === 3 ? 'twice' : 'lost'; } }
    else if (version < 3) { armed = null; die(); }
  }
  /* the power is gone. v0 to v2 lose what was open. v3 reads its plate again */
  function die() {
    const open = openWindows(), ids = [...new Set(open.flatMap((r) => r.ids))];
    down = { t: 1.4, ids, gone: ids.map((id) => 's' + id), read: version === 3 ? sys.store.load().next : heard.length };
    live.result = null; events.push(['off']);
  }
  function revive() {
    const d = down; down = null;
    if (version < 3) {
      const { waits, lids, rows: kept, late } = sys, lost = d.ids.length; journal.push({ crash: T }); fresh(); Object.assign(sys, { waits, lids, rows: kept, late }); wrong += lost;
      sys.lost = new Set(d.ids);
      return finish({ harm: 'crash', broken: lost });
    }
    regrow = new Set(sys.store.load().open.flatMap((r) => r.ids));
    work();
    /* a result that waits on the plate is written by the next step. With saveFirst nobody writes it again */
    const known = new Set([...rows(), ...openWindows(), ...(how.saveFirst ? [] : sys.store.load().output.ended)].flatMap((r) => r.ids)), lost = heard.slice(0, d.read).filter((e) => !known.has(e.id) && !sys.late.has(e.id)).length;
    wrong += lost; finish({ harm: 'crash', broken: lost });
  }
  function follow() {
    const w = watch; if (!w) return;
    const read = (e) => version < 3 || heard.indexOf(e) < sys.store.load().next;
    if (w.harm === 'tunnel' && T >= w.exit + 5) { const held = heard.filter((e) => e.t >= w.from && e.t < w.exit); if (held.every(read)) finish({ harm: 'tunnel', broken: held.filter((e) => !right(e)).length, held: held.length }); }
    if (w.harm === 'slow' && w.e && T >= w.e.at + 5 && heard.includes(w.e) && read(w.e)) finish({ harm: 'slow', broken: right(w.e) ? 0 : 1, lag: sys.s.lag });
    if (w.harm === 'quiet' && T >= w.b + 30) { const stuck = new Set(openWindows().filter((r) => r.end <= T).flatMap((r) => r.ids)).size; finish({ harm: 'quiet', broken: stuck }); }
  }

  /* ---------- the clock ---------- */
  function step(dt) {
    if (down) { if ((down.t -= dt) <= 0) revive(); return; }
    if (armed) strike(dt);
    if (down || question) return;
    T += dt * SPEED; sell(); deliver();
    if (question) return;
    if (version === 0) absorb(sys.made.tick(T).ended);
    if (version === 3 && (pause -= dt) <= 0) { pause = .5; work(); }
    if (quiet && T >= quiet.until) quiet = null;
    follow();
  }
  live.tick = (dt) => { shown += dt; if (live.result && shown > 12) live.result = null; if (question && live.guess) return; question = null; for (let x = dt; x > 1e-6 && !question; x -= .05) step(Math.min(x, .05)); };
  live.events = () => { const l = events; events = []; return l; };

  /* a dial has moved: the same sales are counted again, with the new setting */
  function again(list) {
    fresh(); heard = []; journal = []; wrong = 0; const end = T;
    for (const e of list) { T = e.at; if (version === 0) absorb(sys.made.tick(T).ended); feed(e); if (version === 3 && heard.length % 2 === 0) work(); }
    T = end; if (version === 0) absorb(sys.made.tick(T).ended); if (version === 3) while (heard.length > sys.store.load().next) work();
    events = [];
  }
  live.changed = () => { armed = null; watch = null; quiet = null; question = null; live.result = null; regrow = null; again([...heard]); };

  /* ---------- the start: two and a half minutes of the trip have passed ---------- */
  fresh();
  if (same) { T = same.time; k = same.next; queue = same.queue; again(same.sales); }
  else { while (T < BEFORE) { T += .5; sell(); deliver(); if (version === 0) absorb(sys.made.tick(T).ended); if (version === 3 && T % 2.5 < .5) work(); } events = []; }

  Object.defineProperties(live, {
    busy: { get: () => !!(down || armed || watch || question) }, time: { get: () => T }, next: { get: () => k }, queue: { get: () => queue.map((e) => ({ ...e, at: Math.min(e.at, T + 8) })) },
    sales: { get: () => heard }, journal: { get: () => journal },
    /* what the page has counted, for check.mjs. In v3 a result may still wait on the plate */
    counted: { get: () => { const o = version === 3 ? sys.store.load().output : null; return { rows: o && o.batch > sys.table.last ? [...rows(), ...o.ended] : rows(), late: [...sys.late], settings: sys.s }; } },
  });

  /* ---------- the numbers under the picture ---------- */
  live.meters = () => {
    const z = sys.s.size, open = openWindows(), over = Math.max(0, ...open.map((r) => T - r.end - (version > 1 ? sys.s.lag : 0))), usual = sys.waits.slice(-3).reduce((a, x) => a + x, 0) / Math.max(1, Math.min(3, sys.waits.length)), waits = over > Math.max(8, z / 6) ? over : usual;
    return [[String(wrong), wrong > 0], [`${Math.round(waits)} s`, waits > 12], [String(new Set(open.flatMap((r) => r.ids)).size), false]];
  };

  /* ---------- the picture ---------- */
  live.view = (room) => {
    const z = sys.s.size, cur = trunc(T, z), wide = [Math.max(0, cur - 2 * z), 3 * z + 14], narrow = [Math.max(0, cur - z), 2 * z + 14], from = wide[0];
    const open = new Set(openWindows().flatMap((r) => r.ids)), read = version === 3 ? sys.store.load().next : heard.length;
    const truth = (start) => heard.filter((e) => startsOf(e.t).includes(start)).length;
    const sales = [];
    for (let i = heard.length - 1; i >= 0 && heard[i].at > from - 20; i--) {
      const e = heard[i]; if (e.t < from) continue;
      if (down && open.has(e.id)) continue;
      const state = sys.lost?.has(e.id) ? 'gone' : sys.late.has(e.id) ? 'late' : i >= read ? 'new' : open.has(e.id) ? 'open' : 'done';
      if (state !== 'gone') sales.push({ id: e.id, sold: e.t, heard: e.at, state, from: regrow?.has(e.id) ? 'anchor' : undefined });
    }
    sales.reverse();
    const results = rows().filter((r) => r.start >= from).map((r) => result(r.start, r.count, truth(r.start)));
    const f = {
      v: version, view: { wide, narrow }, size: z, step: sys.s.step, now: T, train: T, quick: true, sales, results,
      lids: [...sys.lids.values()].filter((l) => l.start >= from), dark: !!down, crash: down?.gone,
      line: version > 1 && sys.line.length ? [...sys.line, [sys.line.at(-1)[0], T]] : null, tag: version > 1 && z - (T % z) > 0 ? `${sys.s.lag} s behind` : null,
      tunnel: watch?.harm === 'tunnel' ? [watch.from, watch.b + 4] : null, marks: [],
      plate: version === 3 ? plate(sys.store.load()) : null,
    };
    if (watch?.harm === 'tunnel' && T < watch.exit) { const n = queue.filter((e) => e.at === watch.exit).length; if (n) f.marks.push({ k: 'till', sold: (watch.from + watch.b + 4) / 2, track: .05, side: 'top', text: `${cups(n)} stuck in the till`, short: `${n} in the till`, tone: 'plain' }); }
    if (watch?.harm === 'slow' && watch.e && heard.includes(watch.e)) f.marks.push({ k: 'slow', sold: watch.e.t, heard: watch.e.at, side: 'top', text: 'the slow one', tone: sys.late.has(watch.e.id) ? 'bad' : 'plain' });
    return picture(f, room);
  };

  /* ---------- in words ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    live.guess = guessing && !task;
    const is = (text, ...acts) => ({ text, acts }), ask = (text, ...l) => ({ text, ask: true, acts: l.map(([w, ok]) => [w, () => { question = null; asked = ok ? 'Right.' : 'Not this time.'; events.push([ok ? 'yes' : 'no']); }]) });
    const z = sys.s.size, mine = (t) => clock(trunc(t, z), z < 60);
    if (question && live.guess) {
      if (question === 'tunnel') return ask(`The train is in the tunnel until after ${clock(watch.b, z < 60)}. **Where will the office count the cups sold before that?**`, ['In their own minute', version > 0], ['In the next one', version === 0], ['Nowhere', false]);
      if (question === 'slow') { const e = watch.e, lands = version === 0 ? 'next' : version === 1 ? 'no' : startsOf(e.t).some((s) => (version === 2 ? s + z > sys.made.watermark : s + z > sys.store.load().newest - sys.s.lag)) ? 'own' : 'no'; return ask(`A cup sold at ${clock(e.t, true)} arrives only now, at ${clock(T, true)}. **Where does it count?**`, [`In ${mine(e.t)}`, lands === 'own'], [`In ${mine(T)}`, lands === 'next'], ['Nowhere', lands === 'no']); }
      if (question === 'quiet') return ask(`Nobody buys coffee now. **When does the column of ${mine(T)} get its lid?**`, ['When the clock is past it', version === 0], ['When somebody buys again', version > 0]);
      if (question === 'lost') { const n = new Set(openWindows().flatMap((r) => r.ids)).size; return ask(`The power is going. ${cups(n)} stand in open columns. **How many of them will be lost?**`, ['All of them', true], ['None', false]); }
      if (question === 'twice') return ask('Omar is about to get a result, and the power will fail before the plate is saved. **What does Omar have afterwards?**', ['The result once', true], ['The result twice', false], ['No result', false]);
    }
    if (down) return is(version === 3 ? 'The power is gone, and the memory with it. **The plate is stone.**' : 'The power is gone. The open columns were only in memory.');
    if (armed) return is({ tunnel: 'The tunnel is coming. It begins shortly before the minute turns.', slow: 'One cup will be slow. It is sold shortly before the minute turns.', quiet: 'Soon nobody buys anything any more.', crash: version === 3 ? 'The power goes as soon as a result is on its way to Omar.' : 'The power is about to go.' }[armed.harm]);
    if (watch?.harm === 'tunnel') return is(T < watch.exit ? 'In the tunnel the till has no network. Nina sells, and the office hears nothing.' : 'Out of the tunnel: everything arrives at once.');
    if (watch?.harm === 'slow') return is(watch.e && heard.includes(watch.e) ? 'The slow cup has arrived.' : 'One cup is on its way, and the minute turns meanwhile.');
    if (watch?.harm === 'quiet') return is(T < watch.b ? 'Nobody buys. The clock of the office goes on.' : `The clock is past ${clock(watch.b, z < 60)}. ${version ? '**Where is the lid?**' : 'The column has closed.'}`);
    if (live.result) { const v = verdict(live.result); return { text: (asked ? `**${asked}** ` : '') + v.text, bad: v.bad, acts: v.go !== undefined && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [] }; }
    return is(['A cup counts for the minute in which it arrives. **Every dot with a long line was slow.**', 'A cup counts for the minute in which it was sold. **The first cup of the next minute closes a column.**', `A column closes when the line reaches its end. The line stays **${sys.s.lag} s** behind the newest cup.`, 'The plate holds the open cups and the place in the log. **Omar takes each batch once.**'][version]);
  };
  return live;
}

const verdict = (r) => {
  const n = r.broken, it = n === 1 ? 'it was' : 'they were';
  if (r.harm === 'tunnel') return n ? { bad: true, text: `**${cups(n)} in the wrong minute.** The till sent ${n === 1 ? 'it' : 'them'} after the minute had turned, and arrival is all that counts here.`, go: 1 } : { text: 'Nothing is wrong. The whole till arrived in the order of the sales, so nothing was overtaken.' };
  if (r.harm === 'slow') {
    if (!n) return { text: r.version ? `The slow cup counts. The line stayed ${r.lag} s behind, so its column was still open.` : 'The slow cup counts. It arrived before its minute was over.' };
    if (r.version === 0) return { bad: true, text: '**1 cup in the wrong minute.** It arrived after the minute had turned.', go: 1 };
    if (r.version === 1) return { bad: true, text: '**1 cup thrown away.** A newer cup had arrived first and closed the column.', go: 2 };
    return { bad: true, text: r.mutant ? '**1 cup thrown away, although its column was still open.** It was older than the line.' : '**1 cup thrown away.** The line had passed the end of its column. A longer lag would have waited.' };
  }
  if (r.harm === 'quiet') return n ? { bad: true, text: `**${cups(n)} ${n === 1 ? 'waits' : 'wait'} for a lid.** Only a newer sale closes a column, and nobody buys.` } : { text: 'Nothing waits. The clock of the office closed the column by itself.' };
  if (r.version < 3) return n ? { bad: true, text: `**${cups(n)} gone.** ${it === 'it was' ? 'It was' : 'They were'} only in the memory of the program.`, go: 3 } : { text: 'Nothing was open in this moment, so nothing is lost.' };
  return n ? { bad: true, text: `**${cups(n)} gone for ever.** The plate said the work was done, but Omar never got the result.` } : { text: 'Nothing is lost and nothing is double. The plate had the open cups, and Omar took the batch once.' };
};

/* one field of the table: [what stands there, is it bad, the same in words] */
export const found = (r) => {
  const n = r.broken;
  if (!n) return r.harm === 'quiet' ? 'No cup waits for a lid' : 'Every cup counted right';
  return r.harm === 'quiet' ? `${cups(n)} ${n === 1 ? 'waits' : 'wait'} for a lid` : r.harm === 'crash' ? `${cups(n)} gone` : r.version === 0 ? `${cups(n)} in the wrong minute` : `${cups(n)} thrown away`;
};
export const cell = (r) => [String(r.broken), r.broken > 0, found(r)];
