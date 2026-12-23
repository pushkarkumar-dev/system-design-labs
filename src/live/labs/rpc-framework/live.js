/* The shop under traffic, for "Break it" and the missions. Four people keep asking, and what they hear comes out of the bytes in
   wire.js. One millisecond of the machine takes SLOW of them here. How long the way is, how long a look and a packet take and
   how long somebody waits are settings of this simulation, and not measurements. */
import { ALL, LOOK, PACKET, STEP, createWire } from './wire.js';
import { look } from './scene.js';

export const SLOW = 40, SMALL = 12;                      // times slower, bytes in a lump after "Cut it into lumps"
const PEOPLE = ['Ana', 'Ben', 'Cem', 'Dia'], WANT = ['tea', 'milk', 'rice'], CALL = { all: ['Stock.CountAll', null, 'everything?', 'all?'], seven: ['Stock.OnShelf', 7, 'shelf 7?', '7?'] };
const WINDOW = 320;                                      // ms of the machine on the strip below the pipe
const REMEMBER = 14, PATIENCE = 8 * PACKET, GIANT = 4096; // seconds a result stays, how much longer than one way somebody waits, a tray that nobody can fill
const some = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`, mean = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0);

/* how: what a mission changed in the code (see createWire). same: the machine before the version switch was moved */
export function createLive({ version = 1, far = 20, lump = 1400, own = '', how = {}, same = null, random = Math.random } = {}) {
  const w = createWire({ version, far, lump, how }), live = { version, far, lump, own, wire: w, result: null };
  const people = PEOPLE.map((k, i) => ({ k, tone: i, call: null, what: null, say: null, got: null, next: 2 + i * 11 })), of = (c) => people.find((p) => p.k === c.who), free = () => people.filter((p) => !p.call);
  let carry = 0, seen = 0, shown = 0, waits = [], events = [], armed = null, harm = null, hold = false, quiz = null, wants = false, asked = null, sick = null, flash = null, ring = null, last = null, item = 0, book = [];

  /* ---------- somebody asks ---------- */
  function ask(p, what, o = {}) {
    const [method, args, text, less] = CALL[what] || ['Stock.Count', what, `${what}?`]; Object.assign(p, { what, got: null, say: [text, 'plain', less] }); p.call = w.ask(p.k, method, args, { short: less || text, ...o }); book.push(p.call); if (book.length > 40) book.shift(); return p.call;
  }
  /* two that follow each other never want the same, so an answer that is one behind is always a wrong one */
  const wish = (p) => (p.k === 'Ana' && live.own.trim() ? live.own.trim() : WANT[item++ % WANT.length]);

  /* ---------- guess first ---------- */
  /* the machine stands still until somebody has guessed. right(result) says which answer it was, when the harm is over */
  function stop(text, words, right) { if (!harm || quiz || !(wants || hold)) return; quiz = { text, words, right, pick: null }; hold = true; }
  const everybody = (r) => (r.broken === 0 ? 0 : r.broken < 3 ? 1 : 2), panics = () => [`${harm.who} asked for shelf 7, and the function panics. **How many of the other three hear an error?**`, ['None', 'Some of them', 'All three'], everybody];

  /* ---------- what has happened on the wire ---------- */
  function news() {
    for (const [what, x] of w.take()) {
      if (what === 'heard') {
        const p = of(x); if (p.call !== x) continue; const fine = x.error === undefined, honest = !fine && x.reply && x.of === x && !/^not a/.test(x.error);
        p.say = fine ? [`${x.heard} ${x.args ?? 'packets'}`, x.wrong ? 'bad' : 'plain', String(x.heard)] : [honest ? x.error.replace(/^panic: .*/, 'panic') : 'an error', honest && !/^panic/.test(x.error) ? 'dark' : 'bad', honest && !/^panic/.test(x.error) ? 'no' : 'error'];
        Object.assign(p, { call: null, got: x.reply, next: w.t + 30 + random() * 45 }); if (fine && !x.wrong) { waits.push(w.t - x.at); if (waits.length > 12) waits.shift(); } if (version < 2 && x.of && (x.of !== x || (!fine && !honest))) sick ??= 'behind'; hurt(x, !honest && (!fine || x.of !== x)); events.push(fine && !x.wrong ? ['soft', .3 + p.tone * .16] : ['step', .1]);
      } else if (what === 'gone') { const p = of(x); Object.assign(p, { call: null, say: ['gives up', 'dark', 'gone'], next: w.t + 70 }); events.push(['off']); if (harm) harm.gone = w.t; if (x === harm?.call) stop(`${x.who} has given up. **What do the next ones hear?**`, ['Their own answer', 'An answer that is not theirs', 'An error'], (r) => (!r.broken ? 0 : r.errors === r.broken ? 2 : 1)); }
      else if (what === 'panic') { hold = true; sick = 'dark'; flash = { crash: true, jolt: 1, t: seen }; last = null; events.push(['off']); if (harm) stop(...panics()); }
      else if (what === 'job') { if (harm?.id === 'slow' && x.call === harm.call) { const before = harm.answered; stop(`The worker begins to count for ${harm.who}. **How many answers do the others get before that is done?**`, ['None', 'One', 'Two or more'], (r) => Math.min(2, r.answered - before)); } }
      else if (what === 'stray') { flash = { crash: x.parts.flatMap(({ lump: l }) => ['h', 'n', 'b'].map((q) => l.k + q)), t: seen }; if (harm) harm.late = true; events.push(['step', .5]); }
      else if (what === 'cut') { sick = 'cut'; events.push(['off']); } else if (what === 'stuck') { sick = 'stuck'; if (harm) harm.stuck = w.t; }
      else if (what === 'caught') { ring = ['catch', seen]; flash = { jolt: .3, t: seen }; events.push(['hit']); if (harm) stop(...panics()); } else if (what === 'stopped') { ring = ['limit', seen]; events.push(['hit']); }
      if (what === 'answer' && x.method === 'Stock.CountAll') last = { ...x, until: w.t + 24 };
    }
  }

  /* ---------- breaking it ---------- */
  const start = (id) => () => { armed = { id, at: w.t }; live.result = null; asked = null; };
  Object.assign(live, { cut: start('cut'), slow: start('slow'), leave: start('leave'), seven: start('seven') });
  /* it needs somebody who has no call yet. In v0 and v1 she goes to the front of the line, so that nobody has to wait long for the
     trouble. Shelf 7 waits until the others are free too: they ask at the same moment, and their calls are open when it happens */
  function launch(p = free()[0]) {
    const { id } = armed; if (id === 'seven' && version > 1 && free().length < 3 && w.t < armed.at + 90) return; harm = { id, at: w.t, who: p?.k, hurt: new Set(), errors: 0, ended: 0, answered: 0, wasted: w.wasted }; quiz = null;
    if (id === 'cut') { armed = null; w.lump = SMALL; w.up.left = w.down.left = 0; for (const q of free()) q.next = Math.min(q.next, w.t + 12); return; }
    if (!p) { harm = null; return; } armed = null; const queue = version < 2 && w.turn ? Math.max(0, w.turn.sent + 2 * w.far + LOOK - w.t) : 0; harm.call = ask(p, id === 'seven' ? 'seven' : 'all', id === 'leave' ? { patience: queue + w.far + PATIENCE } : {}); if (w.line.at(-1) === harm.call) w.line.unshift(w.line.pop());
    if (id === 'seven') for (const q of free()) ask(q, wish(q)); else for (const q of free()) q.next = Math.min(q.next, w.t + 4 + random() * 24);
  }
  /* a call has ended while something is being broken. Who is hurt by it? Not the one who made the trouble */
  function hurt(c, bad) { if (!harm || c === harm.call) return; if (harm.id === 'cut' ? c.sent >= harm.at : c.who !== harm.who) { harm.ended++; if (bad) { harm.hurt.add(c.id); if (c.error !== undefined) harm.errors++; } else harm.answered++; } if (harm.gone && c.at !== undefined) harm.after = (harm.after || 0) + 1; }
  const names = (l) => new Set(l.map((c) => c.who)).size;
  function judge() {
    const h = harm, wait = w.waiting, done = (n, more = {}) => { live.result = { harm: h.id, broken: n, who: h.who, version, answered: h.answered, errors: h.errors, wasted: w.wasted - h.wasted, ...more }; harm = null; shown = 0; events.push(['result', live.result]); if (quiz && quiz.pick !== null) { const ok = quiz.right(live.result) === quiz.pick; asked = ok ? 'Right.' : 'Not this time.'; events.push([ok ? 'yes' : 'no']); } quiz = null; };
    if (h.id === 'slow' && h.call.state === 'line') return; if (h.id === 'slow') for (const c of w.line) h.hurt.add(c.who);
    if (w.cut) { if (!wait.length) done(h.hurt.size, { cut: w.cut }); return; }
    if (w.up.form.size > GIANT) { h.giant ??= w.t; if (w.t > h.giant + 70) { sick = 'giant'; done(names(wait), { giant: w.up.form.size }); } return; }
    if (h.stuck) { if (w.t > h.stuck + 90 && wait.length) done(names(wait), { stuck: true }); return; }
    if (h.id === 'cut' && h.ended >= (version === 1 ? 2 : 3)) { if (!sick) { w.lump = live.lump; w.up.left = w.down.left = 0; } done(h.hurt.size); }
    if (h.id === 'slow' && h.call.state === 'done') done(h.hurt.size, { took: Math.round(h.call.over - h.call.at) });
    if (h.id === 'leave' && h.gone && (version < 2 ? (h.after || 0) >= 3 : h.late && (h.after || 0) >= 1)) done(h.hurt.size);
    if (h.id === 'seven' && h.call.state === 'done' && !wait.some((c) => c.at <= h.call.at + 1)) done(h.hurt.size);
  }
  /* hang up and dial again, or switch the light on again: a new connection, and whoever still waits asks once more */
  live.heal = () => { const again = people.filter((p) => p.call); w.restart(); w.take(); w.lump = live.lump; sick = harm = armed = asked = quiz = live.result = ring = last = null; hold = false; again.forEach((p, i) => { p.call = null; p.next = w.t + 3 + i * 7; }); events.push(['step', .7]); };
  const go = () => { hold = false; };

  /* ---------- the clock: dt is seconds of the visitor ---------- */
  function step() {
    w.tick(STEP); news(); if (last && w.t > last.until) last = null; if (hold) return;
    const p = harm?.id === 'cut' && wants && w.up.way[0]; if (p && p.from === 0 && p.note.call.sent >= harm.at && p.due - w.t <= STEP) { stop(`The first ${SMALL} letters arrive at the stock room. **What does it do with them?**`, ['It answers at once', 'It waits for the rest'], (r) => (r.broken ? 0 : 1)); if (hold) return; }
    if (armed && (armed.id === 'cut' || free().length)) launch(armed.who && !armed.who.call ? armed.who : undefined);
    for (const p of people) if (!p.call && w.t >= p.next && !w.dark && !w.cut && !(armed?.id === 'seven' && version > 1)) ask(p, wish(p)); if (harm) judge();
  }
  live.tick = (dt) => {
    seen += dt; shown += dt; if (flash && seen > flash.t + .12) flash = null; if (ring && seen > ring[1] + 1.4) ring = null;
    if (live.result && shown > REMEMBER) { if (sick) live.heal(); live.result = null; asked = null; }
    for (carry += dt * 1000 / SLOW; carry >= STEP && !hold; carry -= STEP) step(); if (hold) carry = 0;
  };
  live.events = () => { const l = events; events = []; return l; };
  live.changed = (id) => { if (id === 'far') w.far = live.far; if (id === 'lump' && harm?.id !== 'cut') { w.lump = live.lump; w.up.left = w.down.left = 0; } };
  Object.defineProperties(live, { busy: { get: () => !!(armed || harm || hold || sick) }, people: { get: () => people } });
  /* somebody in the picture is pressed: he asks for everything */
  live.can = (what) => { const p = /^ask:/.test(what) && people.find((q) => q.k === what.slice(4)); return !!p && !p.call && !live.busy; };
  live.press = (what) => { if (!live.can(what)) return; live.slow(); armed.who = people.find((q) => q.k === what.slice(4)); };

  /* [what stands there, is it bad], in the order of lab.meters */
  live.meters = () => { const wait = mean(waits); return [[String(w.line.length), w.line.length > 1], [waits.length ? `${Math.round(wait)} ms` : 'none yet', wait > 2 * w.far + 60], [some(w.wasted, 'packet'), w.wasted > 0]]; };

  /* a new version: whoever waited asks again there */
  if (same) same.people.forEach((p, i) => { Object.assign(people[i], p.call ? { next: i * 6 } : { say: p.say, got: null, next: Math.max(2, p.next - same.wire.t) }); }); if (same) live.own = same.own ?? own;

  /* ---------- the picture ---------- */
  live.view = (room) => look(w, room, {
    t: w.t + (hold ? 0 : carry), quick: true, places: 49, walk: w.jobs.some((j) => j.method === 'Stock.CountAll') ? undefined : last, ring: ring?.[0], crash: flash?.crash, jolt: flash?.jolt, hot: !live.busy, bars: { calls: book.filter((c) => (c.over ?? Infinity) > w.t - WINDOW && c.state !== 'dropped'), span: WINDOW },
    people: people.map((p) => { const c = p.call, open = c?.state === 'open'; return { k: p.k, name: p.k, tone: p.tone, say: c?.state === 'line' ? [p.say[0], 'line', p.say[2]] : p.say, got: p.got, bib: version > 1 && open ? c.number : null, clock: open && c.end < Infinity ? (c.end - w.t) / (c.end - c.at) : null, press: `ask:${p.k}` }; }),
  });

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    const is = (text, ...acts) => ({ text, acts }), job = w.jobs.find((j) => j.method === 'Stock.CountAll');
    wants = guessing && !task; if (hold) return wants && quiz ? { text: quiz.text, ask: true, acts: quiz.words.map((words, i) => [words, () => { quiz.pick = i; go(); }]) } : is(`${harm?.who || 'Somebody'} asked for shelf 7, and the function panics. The stock room is dark.`, ['What do the others hear?', go]);
    const cure = sick === 'dark' ? ['Start it again', live.heal] : ['Hang up and dial again', live.heal];
    if (live.result) { const v = verdict(live.result); return { text: (asked ? `**${asked}** ` : '') + v.text, bad: v.bad, acts: [...(sick ? [cure] : []), ...(v.go && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [])] }; }
    if (armed) return is('The next one who is free does it. **Watch the shop.**');
    if (harm) {
      const { id, who } = harm; if (id === 'cut') return is(`The pipe hands over ${SMALL} letters at a time now. **Watch how the stock room reads them.**`); if (id === 'seven') return is(w.dark ? 'The light is out over there. The end of the connection is on its way to the shop.' : `${who} asks what lies on shelf 7. There are only three shelves.`);
      const count = job ? ` The worker has counted ${job.done} of ${ALL} packets.` : ''; if (id === 'slow') return is(`${who} asks for everything.${count} ${version < 2 ? (w.line.length ? `**${some(w.line.length, 'other')} ${w.line.length === 1 ? 'stands' : 'stand'} in line.**` : '') : '**The others get their answers meanwhile.**'}`.trim());
      return is(harm.gone === undefined ? `${who} asks for everything, and hangs up when it takes too long.${count}` : harm.stuck ? `The late answer is there, and nobody waits for it. **Watch the pipe.**` : `${who} has given up. ${job ? `**The worker counts on:** ${job.done} of ${ALL}.` : 'What do the next ones hear?'}`);
    }
    if (sick) return { ...is(sick === 'behind' ? '**The answers are one behind.** Whoever asks now hears what was meant for somebody else, or a piece of it.' : 'Nobody gets an answer on this line any more.', cure), bad: true };
    if (version < 2) return is(w.turn ? `${w.turn.who} has the pipe. ${w.line.length ? `**${some(w.line.length, 'other')} ${w.line.length === 1 ? 'stands' : 'stand'} in line,** and the pipe is almost empty.` : 'Nobody else may use it until the answer is back.'}` : 'One call at a time has the pipe. Right now nobody asks.');
    const n = w.open.size; return is(version === 2 ? `${n > 1 ? `**${n} calls are under way** at the same time` : 'Many calls can be under way at the same time'}, each with a number of its own.` : `The pipe of v2, with three rings around every function. The outer one has counted ${some(w.calls, 'call')} and ${some(w.errors, 'error')}.`);
  };
  return live;
}

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => [String(r.broken), r.broken > 0, `${some(r.broken, 'caller')} hurt`];

/* what came of it, in words: { text, bad, go } */
export function verdict({ harm, broken: n, who, version: v, answered, wasted, took, giant, stuck, cut }) {
  const bad = n > 0, others = some(n, 'other');
  if (cut) return { bad, text: `**${some(n, 'caller')} ${n === 1 ? 'hears' : 'hear'} an error.** The stock room has read a length of ${cut.toLocaleString('en-US')} letters. That is more than it takes, so it hangs up.` };
  if (giant) return { bad, text: `**${some(n, 'caller')} ${n === 1 ? 'waits' : 'wait'} for ever.** The stock room has opened a tray with ${giant.toLocaleString('en-US')} places, and that many letters will never come.` };
  if (stuck) return { bad, text: `**${some(n, 'caller')} ${n === 1 ? 'waits' : 'wait'} for ever.** The answer for ${who} lies in front, nobody takes it, and all other answers are stuck behind it.` };
  if (harm === 'cut') return n ? { bad, go: 1, text: `**${some(n, 'caller')} ${n === 1 ? 'hears' : 'hear'} an error.** The first lump was taken for the whole question. The other lumps got errors too, and those are still in the pipe.` } : { text: '**Nobody is hurt.** The length in front says how many letters belong together, so it does not matter how they arrive.' };
  if (harm === 'slow') return n ? { bad, go: 2, text: `**${others} stood in line** behind one slow call, and the pipe was empty most of the time.` } : { text: `**Nobody stood in line.** ${who} got the answer after ${took} ms, and meanwhile the others got ${some(answered, 'answer')}.` };
  if (harm === 'leave') return n ? { bad, go: 2, text: `**${some(n, 'wrong answer')},** and nobody notices. The answer for ${who} went to the next one, and since then everybody hears what the one before has asked.` } : v === 2 ? { go: 3, text: `**Nobody else is hurt.** The answer for ${who} came with a number that nobody has, and was thrown away. But the worker counted ${some(wasted, 'packet')} for nobody.` } : { text: `**Nobody else is hurt,** and the worker stopped ${wasted ? `${some(wasted, 'packet')} after` : 'as soon as'} ${who} had given up.` };
  return n ? { bad, go: 3, text: `**${others} ${n === 1 ? 'hears' : 'hear'} an error.** They have done nothing wrong, but one panic ended the program that worked for all of them.` } : { text: v > 2 ? `**Only ${who} hears an error.** The middle ring caught the panic, and the others got their answers.` : 'Nobody else had a call open, so only one caller hears an error.' };
}
export { LOOK };
