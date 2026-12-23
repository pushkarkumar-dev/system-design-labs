/* The same house under traffic, and four ways to let somebody down. The runtime is rooms.js, the one of the story: who gets
   which room, how long it takes and which number is on the ticket all come out of it. Time runs five times slower than the
   settings say, so that a table can be seen while it is written. */
import { CALL, PHOTO, createRuntime, letDown } from './rooms.js';
import { scene } from './picture.js';

export const SLOW = 5;
const HARM = { ten: ['ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok'], hour: ['ok', 'ok', 'ok'], crash: ['crash', 'ok', 'ok', 'ok', 'ok', 'ok'], hang: ['hang', 'ok', 'ok', 'ok', 'ok', 'ok'] };
const TAG = { crash: ['crash', 'bad'], hang: ['stuck', 'bad'] };
export const cell = (r) => [String(r.broken), r.broken > 0, `${r.broken} let down`];

/* how: the line a mission has changed (rooms.js knows it). same: the machine before the version switch was moved */
export function createLive({ version, rate = 4, init = 800, keep = 5, how = {}, same = null, random = Math.random }) {
  /* in a mission one visitor comes after the other, so that the house looks fine until somebody does the right thing */
  const calmly = !!(how.staysOnList || how.keepsBroken);
  const r = same?.runtime ?? createRuntime({ version, init, keep: keep * 1000, how, random });
  if (same) { r.to(version); r.init = init; r.keep = keep * 1000; }
  const open = same?.open ?? [], shelf = same?.shelf ?? [], broke = [];
  let ids = same?.ids ?? 0, next = r.now + 120, harm = null, last = null, lastFor = 0, events = [], guessing = false, moon = .12, waited = 0, wrong = 0, clock = 0;

  const call = (who, kind, more) => { const c = r.call({ who, kind, asks: 2 + Math.floor(random() * 11), fx: .08 + random() * .84, ...more }); open.push(c); return c; };
  const arrive = () => { call(`c${++ids}`, 'ok'); events.push(['soft', .25]); };
  /* calls that are over go to the shelf, and are counted */
  function file() {
    for (let i = 0; i < open.length; i++) {
      const c = open[i]; if (c.end === null) continue; open.splice(i--, 1); shelf.push(c); if (shelf.length > 40) shelf.splice(0, 10);
      if (c.from === 'init') waited++; if ((c.error && c.kind === 'ok') || c.again) wrong++; events.push(c.error ? ['off'] : ['soft', .35]);
    }
  }
  /* the house goes on for a while. Rooms that break on the way are kept in mind, so that the picture can break them */
  function run(ms, traffic) {
    for (let left = ms; left > 0; left -= 10) {
      const before = r.rooms.slice(); r.until(r.now + Math.min(10, left)); r.sweep(); file();
      for (const q of before) if (q.broke && !r.rooms.includes(q)) { broke.push(q.id); if (broke.length > 24) broke.shift(); }
      if (traffic && r.now >= next && !(calmly && open.length)) { arrive(); next = r.now - Math.log(1 - random() * .98) * 1000 / me.rate; }
    }
  }
  if (!same) { arrive(); run(900, false); events = []; waited = wrong = 0; next = r.now + 100; }

  /* ---------- the four harms ---------- */
  function blow(id) {
    if (harm) return; const no = ++ids; last = null;
    harm = { id, phase: 'show', t: 0, over: 0, guess: null, free: 0, jumped: false, calls: [], queue: HARM[id].map((kind, i) => ({ kind, who: `h${no}-${i}` })) }; events.push(['step', .5]);
  }
  const issue = () => { const q = harm.queue.shift(); harm.calls.push(call(q.who, q.kind)); events.push(['step', .3]); };
  function send() {
    const h = harm; if (!h.queue.length) return;
    if (h.id === 'ten' || h.id === 'hour') { while (h.queue.length) issue(); return; }
    /* one after the other. Behind a call that hangs, the next one does not wait for it */
    const c = h.calls.at(-1); if (!c || (h.id === 'hang' && h.calls.length === 1 && r.now - c.at >= 300) || (c.end !== null && r.now - c.end >= 60)) issue();
  }
  function judge() {
    const h = harm, ok = h.calls.filter((c) => c.kind === 'ok'), count = (f) => ok.filter(f).length;
    last = { harm: h.id, n: ok.length, broken: count((c) => letDown(c) !== null), errors: count((c) => c.error), waits: count((c) => !c.error && c.from === 'init'), same: count((c) => !c.error && c.again), ms: h.calls[0].ms, guess: h.guess, lead: h.guess === null ? '' : h.guess === truth(h) ? '**Right.** ' : '**Not this time.** ' };
    harm = null; lastFor = 0; events.push(['result', { harm: last.harm, broken: last.broken, errors: last.errors }]);
  }

  /* ---------- guess first ---------- */
  const about = () => version < 2;
  /* what the right answer of the question turns out to be */
  function truth(h) {
    const ok = h.calls.filter((c) => c.kind === 'ok'), waits = ok.filter((c) => c.from === 'init').length, down = ok.filter((c) => letDown(c) !== null).length;
    if (h.id === 'hour') return h.calls[0].ms; if (h.id === 'ten') { if (about()) return waits; const same = ok.filter((c) => c.again).length; return same === 0 ? 0 : same < ok.length ? 1 : 2; }
    const n = about() ? waits : down; return n === 0 ? 0 : n === 1 ? 1 : 2;
  }
  function question() {
    const h = harm, answer = (options) => options.map(([w, v]) => [w, () => { if (harm?.phase === 'ask') { harm.guess = v; harm.phase = 'run'; } }]);
    if (h.id === 'hour') return { text: 'Every window is dark, and three people call. **How long does the first one wait?**', acts: answer([['50 ms', CALL], [`${PHOTO + CALL} ms`, PHOTO + CALL], [`${me.init + CALL} ms`, me.init + CALL]]) };
    if (h.id === 'ten' && about()) { const f = h.free, nums = f > 0 && f < 10 && f !== 5 ? [0, f, 10 - f, 10] : [0, 5, 10]; return { text: `**${h.free} ${h.free === 1 ? 'room is' : 'rooms are'} open, and ten people call.** How many of them have to wait for a table?`, acts: answer([...new Set(nums)].sort((a, b) => a - b).map((n) => [n ? `${n} of them` : 'None', n])) }; }
    const three = [['None', 0], [h.id === 'ten' ? 'Some of them' : 'One', 1], [h.id === 'ten' ? 'All of them' : 'Most of them', 2]];
    if (h.id === 'ten') return { text: 'Ten people call at the same moment. **How many of them get a number that somebody else has?**', acts: answer(three) };
    const what = h.id === 'crash' ? 'One call crashes the function.' : 'One call never ends.';
    return { text: `${what} Five others follow. **How many of those ${about() ? 'have to wait for a table' : 'are let down'}?**`, acts: answer(three) };
  }

  /* ---------- the clock: dt is seconds of the visitor ---------- */
  function advance(dt) {
    clock += dt; if (last && (lastFor += dt) > 13) last = null; const h = harm, ms = dt * 1000 / SLOW; moon += ((h?.id === 'hour' && h.jumped ? .88 : .12) - moon) * Math.min(1, dt * (h?.id === 'hour' ? 2.4 : .25));
    if (!h) { run(ms, true); return; }
    if (h.phase === 'ask') { if (guessing) return; h.phase = 'run'; }
    if (h.phase === 'show') {
      h.t += dt; run(ms, false); if (h.id === 'hour' && !h.jumped && h.t > .5) { h.jumped = true; r.until(r.now + 3600e3); file(); events.push(['off']); }
      if (h.t > (h.id === 'hour' ? 2.1 : 1.1) && !(h.id === 'ten' && open.length)) { h.free = new Set(r.free.map((f) => f.room)).size; h.phase = guessing ? 'ask' : 'run'; }
      return;
    }
    send(); const stuck = !h.queue.length && h.id === 'hang' && h.calls.slice(1).every((c) => c.end !== null); run(stuck ? ms * 3 : ms, false); send();
    if (!h.queue.length && h.calls.every((c) => c.end !== null) && (h.over += dt) > .7) judge();
  }

  /* ---------- in words ---------- */
  const IDLE = ['Every call gets a room of its own, **and the room is thrown away after one look.** So everybody waits for a new table.', 'A room stays open after a call. **One visitor after the other is served at once.** A crowd is another matter.', 'A new room unfolds from the photo, with the table in it. **Look at the numbers on the tickets.**', 'From the photo, and then new dice. **Now try to let somebody down.**'];
  const SHOW = { ten: '**Ten people call at the same moment.** A room takes one caller at a time.', hour: '**An hour goes by, and nobody calls.** A room without work costs money, so it is closed.', crash: 'Somebody asks something that crashes the function. **Five others come after them.**', hang: 'One call waits for something that never comes. **Five others call meanwhile.**' };
  function result(l) {
    const own = { crash: ' The one whose call crashed got an error.', hang: ' The stuck call was stopped after 2 seconds.' }[l.harm] ?? '';
    if (l.errors) return `**${l.errors} of ${l.n} got an error.**${how.staysOnList ? ' They were sent into one room together.' : how.keepsBroken ? ' The broken room was kept, and handed out again.' : ''}`;
    if (l.same) return `**${l.same} of ${l.n} got a number that somebody else has.** The dice are on the photo.`;
    if (l.waits) return `**${l.waits} of ${l.n} had to wait for a table.**${version === 0 ? ' Every room is new.' : l.harm === 'hour' ? ' Every light was off.' : ' No open room was free.'}${own}`;
    return `**Nobody was let down.**${l.harm === 'hour' ? ` The first one waited ${l.ms} ms.` : version > 1 ? ' A new room comes from the photo.' : ' A free room was there.'}${own}`;
  }
  function tell({ guessing: g, to, task }) {
    guessing = g && !task;
    if (harm) {
      if (harm.phase === 'ask' && guessing) return { ...question(), bad: true, ask: true };
      const stuck = harm.id === 'hang' && harm.phase === 'run' && !harm.queue.length && harm.calls.slice(1).every((c) => c.end !== null);
      return { text: stuck ? 'The others are done. **One room is still stuck,** and after 2 seconds it is stopped.' : SHOW[harm.id], bad: harm.phase === 'run', acts: [] };
    }
    if (last) return { text: last.lead + result(last), bad: last.broken > 0, acts: task || version > 2 || !last.broken ? [] : [[`The same in v${version + 1}`, () => { me.again = last?.harm; to(version + 1); }]] };
    return { text: IDLE[version], bad: false, acts: [] };
  }

  /* ---------- the picture ---------- */
  function picture(room) {
    const now = r.now, walk = {}, tags = {}, street = [];
    for (const c of open) { if (c.from !== 'free' && now - c.at < 60 && c.who[0] === 'c') walk[c.who] = [c.fx, (now - c.at) / 60]; if (TAG[c.kind]) tags[c.who] = TAG[c.kind]; }
    if (harm && (harm.id !== 'hour' || (harm.jumped && harm.t > 1.3) || harm.phase !== 'show')) harm.queue.forEach((q) => street.push({ who: q.who, tag: TAG[q.kind] }));
    const oldest = open.reduce((n, c) => Math.max(n, now - c.at), 0), done = shelf.findLast((c) => !c.error);
    const watch = oldest >= 20 ? [Math.round(oldest / 10) * 10, 'waiting longest'] : done ? [done.ms, 'the last one'] : null;
    return scene(r, { live: true, grid: 10, tickets: shelf, moon, walk, tags, street, watch, broke: broke.slice(), stagger: harm?.id === 'hour', more: r.rooms.filter((q) => q.place >= 10).length })(room);
  }

  const me = {
    rate, init, keep, again: null, runtime: r, open, shelf, get ids() { return ids; }, get busy() { return !!harm; },
    tick(dt) { if (same?.again && clock > .8) { const id = same.again; same.again = null; blow(id); } advance(Math.min(dt, .1)); },
    view: picture, tell, events() { const e = events; events = []; return e; },
    meters: () => [[String(r.rooms.length), false], [String(waited), waited > 0], [String(wrong), wrong > 0]],
    changed(id) { if (id === 'init') r.init = me.init; else if (id === 'keep') r.keep = me.keep * 1000; else next = Math.min(next, r.now + 1000 / me.rate); },
    ...Object.fromEntries(Object.keys(HARM).map((id) => [id, () => blow(id)])),
  };
  return me;
}
