/* The server under traffic, for "Break it" and the missions. Clients keep knocking, send a request and go. What they get
   comes out of the rules in doors.js. How long a walk takes, how often a client comes and how slow a slow client is are
   settings of this simulation. */
import { CROWD, DOORS, createDoors } from './doors.js';
import { look, photo } from './scene.js';

const STEP = .05, REMEMBER = 14, OLD = 3, WALK = .07;       // seconds: a fixed step, a result stays, too long without an answer, one walk
const some = (n, one, many = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

/* how: what a mission changed in the code, see doors.js. same: the server before the switch was moved */
export function createLive({ version = 1, rate = 1.2, how = {}, random = Math.random } = {}) {
  const live = { version, rate, result: null };
  let w, plan, harm, quiz, hold, wants = false, asked = null, carry = 0, shown = 0, events = [], next = 0, dirty = false, quiet = 0, rung = 0, marks = {}, log = [];

  function open() {
    w = createDoors({ version, how, walk: WALK, drain: .8, slow: 2.6 }); plan = []; harm = quiz = null; hold = false; dirty = false; marks = {}; log = []; next = .2; carry = 0;
  }
  open();

  /* a door where nobody is, or where somebody was answered a moment ago */
  function free() {
    const open = Array.from({ length: DOORS }, (_, i) => i).filter((i) => { const c = w.at(i); return !c || (c.state === 'done' && w.t - c.doneAt > .8); });
    return open.length ? open[Math.floor(random() * open.length)] : null;
  }
  const knock = (name = '') => { const i = free(); return i === null ? null : w.knock(i, name); };
  const at = (s, run) => { plan.push({ at: w.t + s, run }); plan.sort((a, b) => a.at - b.at); };
  /* the result comes after `s` seconds. When people are stuck by then, nobody new knocks shortly before, so that the
     result and the meter agree */
  const judgeAt = (s) => { at(s - 2.5, () => { if (w.waiting(2).length) next = Infinity; }); at(s, judge); };
  const come = (then, name = '', wait = .15) => { const c = knock(name); if (c) at(wait, () => then(c)); return c; };

  /* ---------- clients keep coming ---------- */
  function traffic() {
    if (w.t < next) return; next = w.t + (1 / live.rate) * (.6 + random() * .8);
    if (w.waiting().length < 24) come(w.ask);
  }

  /* ---------- guess first ---------- */
  function stop(text) { if (!harm || quiz || !wants) return; quiz = { text, words: ['Nobody', 'One', 'Many'], right: (r) => (r.broken === 0 ? 0 : r.broken === 1 ? 1 : 2), pick: null }; hold = true; }
  const go = () => { hold = false; };

  /* ---------- breaking it ---------- */
  function judge() {
    const lost = w.waiting(1.5), h = harm; if (!lost.length) next = Math.min(next, w.t + .3);
    live.result = { harm: h.id, broken: lost.length, version, threads: w.threads() }; harm = null; shown = 0; events.push(['result', live.result]);
    if (quiz && quiz.pick !== null) { const ok = quiz.right(live.result) === quiz.pick; asked = ok ? 'Right.' : 'Not this time.'; events.push([ok ? 'yes' : 'no']); } quiz = null;
  }
  function start(id) {
    if (harm) return false; if (live.result || dirty) open(); live.result = null; asked = null; dirty = true; harm = { id }; events.push(['off']); next = w.t + .5; return true;
  }
  Object.assign(live, {
    silent() { if (!start('silent')) return; const c = knock('Dan'); if (c) marks[c.door] = 'says nothing'; at(.6, () => stop('Dan connects and says nothing. Others keep coming. **Who gets no answer because of that?**')); judgeAt(8); },
    half() {
      if (!start('half')) return; const c = knock('Cat'); if (!c) return; marks[c.door] = 'half sent'; at(.2, () => w.half(c));
      at(.8, () => stop('Cat sends half a request, and the rest much later. **Who else is kept waiting until then?**'));
      judgeAt(8); at(10, () => { delete marks[c.door]; w.ask(c); });
    },
    burst() {
      if (!start('burst')) return; next = w.t + 10; for (let i = 0; i < 12; i++) come(w.long, '', .1 + i * .02);
      at(.6, () => stop('Twelve clients send 8 KB each, all at once. **How many of them are still waiting in the end?**')); judgeAt(10);
    },
    big() {
      if (!start('big')) return; const c = come(w.big, 'Eve'); if (c) marks[c.door] = 'asks for 4 MiB';
      at(.8, () => stop('Eve asks for 4 MiB and takes it slowly. **How many are still waiting in the end?**')); judgeAt(9);
    },
    crowd() {
      if (!start('crowd')) return; w.crowd = true;
      if (version === 0) w.knock(-1);                                  // one of the silent ones is first in line
      at(.8, () => stop(`${CROWD.toLocaleString('en-US')} silent clients connect. **How many of the others get no answer because of them?**`)); judgeAt(8);
    },
  });
  live.heal = () => { open(); live.result = null; asked = null; events.push(['step', .7]); };

  /* ---------- time ---------- */
  function step() {
    w.tick(STEP);
    for (const [what, x] of w.take()) {
      if (what === 'answer') { events.push(['soft', .3 + (x % 5) * .12]); log.push({ t: w.t, walks: w.total }); }
      else if (what === 'ring' && x !== 'front' && w.t - rung > .5) { rung = w.t; events.push(['step', .25]); }
    }
    while (plan.length && plan[0].at <= w.t && !hold) plan.shift().run();
    if (hold) return; traffic(); w.sweep(3); if (log.length > 30) log.splice(0, log.length - 30);
  }
  live.tick = (dt) => {
    shown += dt; if (live.result && shown > REMEMBER) live.heal();
    for (carry += dt; carry >= STEP && !hold; carry -= STEP) step(); if (hold) carry = 0; quiet += dt;
  };
  live.events = () => { const l = events; events = []; return l; };
  live.changed = () => {};
  Object.defineProperties(live, { busy: { get: () => !!(harm || hold || live.result) }, server: { get: () => w } });

  /* an empty door is pressed: a client connects there and says nothing. Pressed again, it sends */
  live.can = (what) => { if (!/^door:/.test(what) || harm || live.result) return false; const c = w.at(+what.slice(5)); return !c || c.state === 'done' || c.sent === 0; };
  live.press = (what) => {
    if (!live.can(what)) return; const i = +what.slice(5), c = w.at(i);
    if (c && c.state !== 'done') { delete marks[i]; w.ask(c); events.push(['ride']); return; }
    w.knock(i, 'Dan'); marks[i] = 'says nothing'; dirty = true; events.push(['off']);
    at(9, () => { const d = w.at(i); if (d && d.sent === 0) { delete marks[i]; w.ask(d); } });
  };

  /* [what stands there, is it bad], in the order of lab.meters */
  live.meters = () => {
    const n = w.waiting().length, a = log[0], b = log.at(-1), per = log.length > 3 ? (b.walks - a.walks) / (log.length - 1) : null, t = w.threads();
    return [[n.toLocaleString('en-US'), w.waiting(OLD).length > 0], [per === null ? 'none yet' : per.toFixed(1), false], [t.toLocaleString('en-US'), t > 100]];
  };

  live.view = (room) => {
    /* a label goes away with its client, so that the next one at that door does not inherit it */
    for (const i of Object.keys(marks)) { const c = w.at(+i); if (!c || c.state === 'done') delete marks[i]; }
    return look(photo(w), room, { quick: true, press: !harm && !live.result, mark: { ...marks }, walks0: 0 });
  };

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    const is = (text, ...acts) => ({ text, acts }); wants = guessing && !task;
    if (hold) return quiz && wants ? { text: quiz.text, ask: true, acts: quiz.words.map((words, i) => [words, () => { quiz.pick = i; go(); }]) } : is('The server stands still.', ['Go on', go]);
    if (live.result) { const v = verdict(live.result); return { text: (asked ? `**${asked}** ` : '') + v.text, bad: v.bad, acts: [['Start again', live.heal], ...(v.go && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [])] }; }
    if (harm) {
      const id = harm.id, stuck = version === 0 && w.waiting(1).length > 1;
      if (stuck && id !== 'burst') return { ...is('**The worker waits at one door.** Behind all the others, bytes lie and bells ring.'), bad: true };
      if (id === 'silent') return is(version === 0 ? '**Dan connects and says nothing.** The worker will let him in and call read.' : version === 1 ? 'Dan gets a worker who sleeps at that door. **Everybody else goes on.**' : 'Dan is on the watch list, and no bell of Dan rings. **Everybody else goes on.**');
      if (id === 'half') return is(version === 0 ? '**Half a request is here.** The worker reads it and waits for the rest.' : '**Half a request is here.** It waits behind its door for the rest.');
      if (id === 'burst') return is(`Twelve requests of 8 KB. **A read takes 4 KB, so each one needs two.**`);
      if (id === 'big') return is(version < 2 ? '**Eve takes the answer slowly,** and the worker who writes it waits for her.' : 'Only a part of the answer fits. **The rest goes when the door has room.**');
      return is(version === 1 ? '**10,000 doors, and a worker at every one.** Look at the memory set aside.' : version === 0 ? '**One of the 10,000 gets the worker,** and says nothing.' : '10,000 doors on the watch list. **Only those that ring are looked at.**');
    }
    return is(['One worker, one door at a time. **Press an empty door:** somebody connects there and says nothing.', 'Every client gets a worker of its own. **Press an empty door,** or break something.', 'One worker goes only to the doors that have rung. **Press an empty door,** or break something.', 'Orders go into one tray, finished work comes out of the other. **Break something.**'][version]);
  };
  return live;
}

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => [String(r.broken), r.broken > 0, `${some(r.broken, 'client')} kept waiting`];

/* what came of it, in words: { text, bad, go } */
export function verdict({ harm, broken: n, version: v, threads }) {
  if (!n) {
    if (harm === 'crowd' && v === 1) return { go: 2, text: `**Nobody waits, but there are now ${threads.toLocaleString('en-US')} workers,** almost all of them asleep at silent doors.` };
    if (harm === 'silent') return { go: v === 0 ? 1 : 0, text: '**Nobody is kept waiting.** A silent client holds up nothing but its own door.' };
    if (harm === 'big') return { go: v < 2 ? 2 : 0, text: v === 0 ? '**Everybody is answered in the end.** The others stood still while Eve took her answer.' : '**Everybody is answered.** The slow client got the answer in parts, and nobody waited.' };
    return { go: v === 0 ? 1 : 0, text: '**Nobody is left without an answer.** Half a request and long ones are read in parts.' };
  }
  const who = some(n, 'client');
  if (v === 0) return { bad: true, go: 1, text: `**${who} kept waiting.** Their requests are here, and the one worker stands at another door.` };
  if (harm === 'burst') return { bad: true, text: `**${who} will wait for ever.** Half of each request was read, and no bell rings for what was already there.` };
  return { bad: true, text: `**${who} will wait for ever.** A part of the answer went out, and nobody asked to be told when there is room.` };
}
