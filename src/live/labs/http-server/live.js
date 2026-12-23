/* The server under traffic, for "Break it" and the missions. Ana, Ben and Cem send their requests through one pipe, and the
   server has five places for connections. Every letter is read by stream.js. A second here is a second of the machine:
   5 seconds for the headers as in v3, and pictures that take a moment or six seconds, which are settings of this simulation. */
import { HEAD_TIME, createHouse, createReader, get, post, twice } from './stream.js';
import { answer, dia, photo } from './scene.js';

const DT = 1 / 30, PICTURE = .7, SLOW_PICTURE = 6, QUICK = .25, KNOCK = .45, PLACES = 5, REMEMBER = 14, DRIP = 4, PATIENCE = 10;
const PEOPLE = ['Ana', 'Ben', 'Cem'], FOOD = ['milk', 'rice', 'tea'];
const some = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`, mean = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0);
const short = (s) => (s.length > 18 ? s.slice(0, 16) + '..' : s);

export function createLive({ version = 1, speed = 55, word = '', how = {}, same = null, random = Math.random } = {}) {
  const live = { version, speed, word, result: null };
  let t = 0, carry = 0, shown = 0, turn = 0, next = .2, item = 0, pictures = 0, ep = 0, debt = 0, hurt = same?.hurt ?? 0;
  let house, queue = [], out = [], log = [], waits = [], events = [], conn = { state: 'open', at: 0 };
  let armed = null, harm = null, quiz = null, hold = false, wants = false, asked = null, slots = [], visitor = null;
  const heard = Object.fromEntries(PEOPLE.map((p) => [p, { text: 'has not asked yet', bad: false }]));

  /* ---------- the connection ---------- */
  function dial() { const shop = house?.shop; house = createHouse({ version, how, shop }); if (!shop) house.shop.items.push('bread'); ep++; conn = version === 0 ? { state: 'knock', at: t + KNOCK } : { state: 'open', at: t }; }
  dial(); if (same) house.shop.items.splice(0, 1, ...same.items); conn = { state: 'open', at: 0 };

  /* a client writes. In v0 and v1 the phones wait for an answer before the next one writes, unless a harm writes by itself */
  const ask = (who, text, o = {}) => { const q = { who, text, at: t, ...o }; queue.push(q); if (heard[who]) heard[who] = { text: 'waits for an answer', bad: false }; return q; };
  function send() {
    if (conn.state !== 'open') return;
    while (queue.length && (queue[0].now || out.length < (version < 2 ? 1 : 4))) { const q = queue.shift(); house.send(q.who, q.text, t); out.push(q); events.push(['step', .25]); }
  }
  function traffic() {
    if (t < next || armed || (harm && harm.id !== 'drip' && harm.id !== 'half')) return; next = t + 1.1 + random() * .7; if (queue.length + out.length > 3) return;
    const who = PEOPLE[turn++ % 3];
    if (who === 'Ana') ask(who, get(`/picture/${(pictures++ % 9) + 1}`));
    else if (who === 'Ben' || version === 0) ask(who, get('/list'));
    else ask(who, post('/add', FOOD[item++ % 3]));
  }

  /* ---------- the server ---------- */
  const working = () => house.jobs.some((j) => j.state === 'work');
  function read() {
    debt = Math.min(debt + DT * live.speed, 6);
    while (debt >= 1 && house.pipe.length && !(version < 2 && house.jobs.some((j) => j.state !== 'sent'))) {
      debt--; const got = house.read(t);
      if (got.req) { const j = house.jobs.at(-1), slow = j.path === '/picture/big', own = j.path.startsWith('/picture/') ? (slow ? SLOW_PICTURE : PICTURE) : QUICK;
        const before = house.jobs.slice(0, -1).filter((q) => q.state !== 'sent'), wait = j.safe ? before.filter((q) => !q.safe) : before; j.ready = Math.max(t, ...wait.map((q) => q.ready)) + own; j.ep = ep; log.push(j); if (got.req.method === 'POST' && house.shop.items.length > 3) house.shop.items.shift(); events.push(['soft', .2 + (j.no % 4) * .15]); }
      if (got.refuse) { const j = house.jobs.at(-1); j.ready = t + .3; j.state = 'work'; j.ep = ep; log.push(j); events.push(['hit']); }
      if (got.drop) { hangUp(); return; }
    }
    if (!house.pipe.length) debt = 0;
  }
  function deliver() {
    let held = false;
    for (const j of house.jobs) {
      if (j.state === 'sent') continue;
      if (t >= j.ready && !held) { j.state = 'sent'; receive(j); if (j.closing) { hangUp(); return; } continue; }
      if (t >= j.ready) j.state = 'held'; held = true;
    }
  }
  /* an answer carries no number: it goes to whoever has waited longest */
  function receive(j) {
    const q = out.shift(), list = j.status === 200 && !/^(added|picture)/.test(j.body);
    if (!q) return;
    j.note = `to ${q.who}`;
    const right = j.status === 200 && (q.text.startsWith('POST') ? j.body.startsWith('added') : q.text.includes('/list') ? list : j.body.startsWith('picture'));
    const text = j.status !== 200 ? `error ${j.status}` : list ? (j.body ? `list: ${j.body}` : 'an empty list') : j.body;
    if (heard[q.who]) heard[q.who] = { text: short(text), bad: !right };
    events.push(right ? ['soft', .5] : ['no']);
    waits.push(t - q.at); if (waits.length > 6) waits.shift();
    if (harm) got(q, right, j);
  }
  /* the server shuts the connection. Whoever got no answer asks again, on a new one */
  function hangUp() {
    const again = out.filter((q) => q.who !== 'upload'), lost = out.filter((q) => q.who === 'upload'); out = [];
    for (const j of house.jobs) if (j.state !== 'sent') j.state = 'sent';
    queue = [...again, ...queue]; if (harm) for (const q of lost) got(q, false, null);
    if (version > 0) events.push(['off']); conn = { state: 'closed', at: t + 1.2 };         // long enough to be seen house.pipe.length = 0;
  }

  /* ---------- breaking it ---------- */
  const start = (id) => () => { armed = { id, at: t }; live.result = null; asked = null; queue = []; };
  Object.assign(live, { short: start('short'), drip: start('drip'), half: start('half'), two: start('two'), slow: start('slow') });
  const quiet = () => !out.length && !queue.length && !house.pipe.length && conn.state === 'open' && !house.reader.started();
  function launch() {
    const { id } = armed, shared = id === 'short' || id === 'two' || id === 'slow';
    if (version === 0 && shared && conn.state === 'closed') return;
    if (shared && !(version === 0 ? !out.length && !queue.length : quiet())) return;
    armed = null; harm = { id, at: t, done: 0, late: 0, waiting: 0 }; quiz = null;
    if (id === 'short') { const w = live.word.trim() || 'cakes'; harm.word = w; ask('Ana', post('/add', w, w.length - 1), { now: true, harm: true }); ask('Ben', get('/list'), { now: version > 0, harm: true }); }
    if (id === 'two') { harm.salt = house.shop.items.filter((x) => x === 'salt').length; ask('upload', twice(), { now: true, harm: true }); ask('Ben', get('/list'), { now: version > 0, harm: true }); }
    if (id === 'slow') {
      ask('Ana', get('/picture/big'), { now: true, harm: true });
      /* in v0 each request has a connection of its own, so nobody stands behind the slow one */
      if (version === 0) harm.own = t + KNOCK + PICTURE + .5; else { ask('Ben', get('/picture/2'), { now: true, harm: true }); ask('Cem', get('/list'), { now: true, harm: true }); }
      harm.waiting = version === 0 ? 1 : 3;
    }
    if (id === 'drip' || id === 'half') {
      slots = Array.from({ length: PLACES - 1 }, (_, i) => { const reader = createReader(version, how), first = id === 'half' ? 'GET /li' : 'G'; reader.arrive(t); for (const c of first) reader.take(c, t); return { reader, sent: first, drip: id === 'drip', next: t + DRIP - i * .3 }; });
      visitor = { name: 'Dia', at: t + 1, state: 'none' };
    }
    if (wants) harm.ask = t + .5;
  }
  /* an answer for somebody who was asked for while something is broken */
  function got(q, right, j) {
    if (!q.harm) return;
    if (harm.id === 'short' && q.who === 'Ben') judge(right ? 0 : 1, { ben: right ? 'list' : 'error' });
    else if (harm.id === 'two' && q.who === 'Ben') { const salt = house.shop.items.filter((x) => x === 'salt').length > harm.salt; judge(right && !salt ? 0 : 1, { salt }); }
    else if (harm.id === 'slow') { harm.done++; if (q.who !== 'Ana' && t - q.at > SLOW_PICTURE - 2) harm.late++; if (harm.done === harm.waiting) judge(harm.late, {}); }
  }
  function judge(broken, more) {
    hurt += broken; const h = harm; harm = null; shown = 0;
    live.result = { harm: h.id, broken, version, word: h.word, ...more }; events.push(['result', live.result]);
    if (quiz && quiz.pick !== null) { const ok = quiz.right(live.result) === quiz.pick; asked = ok ? 'Right.' : 'Not this time.'; events.push([ok ? 'yes' : 'no']); }
    quiz = null; hold = false;
    next = t + 2.5;                                          // the phones pause, so that an answer too many finds nobody
  }

  /* ---------- the places ---------- */
  function places() {
    slots.forEach((s) => {
      if (!s.reader) return;
      if (s.drip && t >= s.next) { const all = get('/list').replace(/\r\n/g, '\n'), c = all[s.sent.length % all.length]; s.sent += c; s.next = t + DRIP; s.reader.arrive(t); s.reader.take(c, t); events.push(['step', .1]); }
      if (s.reader.expired(t) || s.reader.closed) { s.reader = null; events.push(['hit']); }
    });
    if (!visitor) return;
    if (visitor.state === 'none' && t >= visitor.at) { visitor.state = 'waits'; visitor.since = t; }
    if (visitor.state === 'waits' && slots.some((s) => !s.reader)) { visitor.state = 'in'; visitor.done = t + KNOCK + QUICK; events.push(['soft', .8]); }
    if (harm && (harm.id === 'drip' || harm.id === 'half')) {
      if (visitor.state === 'in' && t >= visitor.done) judge(0, { took: Math.round(visitor.done - visitor.since) });
      else if (visitor.state === 'waits' && t > harm.at + PATIENCE) { visitor.state = 'stuck'; judge(1, {}); }
    }
    if (!harm && visitor.state === 'in' && t > visitor.done + 2 && slots.every((s) => !s.reader)) { visitor = null; slots = []; }
  }

  /* ---------- guess first: the machine stands still until somebody has guessed ---------- */
  function quizFor(id) {
    const q = (text, words, right) => ({ text, words, right, pick: null });
    if (id === 'short') return q("Ana's header says one letter less than her word has. **What does Ben get, who asks for the list?**", ['The list', 'An error', 'Nothing at all'], (r) => (r.ben === 'list' ? 0 : 1));
    if (id === 'two') return q('One upload gives two lengths, and a request hides inside it. **What does the shop do?**', ['Turns it away', 'Takes the upload', 'Also runs the hidden one'], (r) => (r.salt ? 2 : 0));
    if (id === 'drip') return q('Four strangers now send one letter every 4 seconds. **Does Dia get in?**', ['Yes, after a while', 'Yes, at once', 'No, never'], (r) => (r.broken ? 2 : r.took < 2 ? 1 : 0));
    if (id === 'half') return q('Four strangers send half a request, and then nothing. **Does Dia get in?**', ['Yes, after a while', 'Yes, at once', 'No, never'], (r) => (r.broken ? 2 : r.took < 2 ? 1 : 0));
    return q("Ana's picture takes six seconds. Ben asks for a small one right after her. **When does Ben get it?**", ['Right away', 'After Ana has hers', 'Never'], (r) => (r.broken ? 1 : 0));
  }

  /* ---------- the clock ---------- */
  function step() {
    t += DT;
    if (conn.state === 'closed' && t >= conn.at) dial();
    if (conn.state === 'knock' && t >= conn.at) conn.state = 'open';
    if (armed) launch();
    traffic(); send(); read(); deliver();
    if (harm?.own && t >= harm.own) { harm.own = null; heard.Ben = { text: 'picture 2', bad: false }; heard.Cem = { text: 'the list', bad: false }; }
    places();
    if (harm?.ask && t >= harm.ask) { quiz = quizFor(harm.id); harm.ask = null; hold = true; }
  }
  live.tick = (dt) => {
    shown += dt; if (live.result && shown > REMEMBER) { if (sick()) live.heal(); live.result = null; asked = null; }
    if (hold) { carry = 0; return; }
    for (carry += dt; carry >= DT && !hold; carry -= DT) step();
  };
  live.events = () => { const l = events; events = []; return l; };
  live.changed = () => {};
  const held = () => slots.filter((s) => s.reader).length;
  const sick = () => !harm && !armed && held() > 0;
  live.heal = () => { slots = []; visitor = null; armed = harm = quiz = asked = live.result = null; hold = false; events.push(['step', .7]); };
  Object.defineProperties(live, { busy: { get: () => !!(armed || harm || hold || sick()) }, hurt: { get: () => hurt }, items: { get: () => [...house.shop.items] } });

  /* [what stands there, is it bad], in the order of lab.meters */
  live.meters = () => { const n = 1 + held(), w = mean(waits); return [[`${n} of ${PLACES}`, n === PLACES], [waits.length ? `${w.toFixed(1)} s` : 'none yet', w > 4], [some(hurt, 'person', 'people'), hurt > 0]]; };

  /* ---------- the picture ---------- */
  live.view = () => {
    const list = [{ name: 'this pipe', short: 'pipe', state: 'you', text: conn.state === 'closed' ? 'closed' : 'in use', clock: null }];
    for (let i = 0; i < PLACES - 1; i++) { const s = slots[i]; list.push(s?.reader ? { name: 'stranger', short: '?', state: 'slow', text: s.sent.slice(-9).replace(/\n/g, ' '), tiny: s.sent.slice(-4).replace(/\n/g, ' '), clock: version === 3 ? (s.reader.end - t) / HEAD_TIME : null, bad: visitor?.state === 'stuck' } : { name: 'free', short: 'free', state: 'free', text: '', clock: null }); }
    const outside = !visitor || visitor.state === 'none' ? null : visitor.state === 'waits' ? dia('wait', `waits ${Math.round(t - visitor.since)} s`) : visitor.state === 'stuck' ? dia('stuck', 'cannot get in', 'no place') : dia('in', 'got in');
    const view = photo(house, { places: list, outside, ep, closed: conn.state === 'closed' && version > 0, idle: conn.state === 'knock' ? 'knock, knock: a new pipe' : conn.state === 'closed' ? 'closed after the answer' : 'nothing in the pipe', heard: PEOPLE.map((name) => ({ name, ...heard[name] })), why: harm?.id === 'two' || live.result?.harm === 'two' ? 'two lengths' : null });
    view.desk.jobs = log.slice(-8).map(answer); view.quick = true; return view;
  };

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    wants = guessing && !task;
    if (hold && quiz) return { text: quiz.text, ask: true, acts: quiz.words.map((words, i) => [words, () => { quiz.pick = i; hold = false; }]) };
    const cure = ['Hang up on the strangers', live.heal];
    if (live.result) { const v = verdict(live.result); return { text: (asked ? `**${asked}** ` : '') + v.text, bad: v.bad, acts: [...(sick() ? [cure] : []), ...(v.go && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [])] }; }
    if (armed) return { text: 'It starts when the pipe is empty. **Watch the reading head.**', acts: [] };
    if (harm) {
      const text = { short: `Ana's header says one letter less than her word has. **Watch the last letter.**`, two: 'This upload says twice how long it is. **Watch what the server makes of it.**', slow: version < 2 ? 'Ana asks for a picture that takes long. **What happens to the letters behind hers?**' : "Ana's picture takes long. **The others are read, and their work starts.**", drip: version === 3 ? 'Strangers send a letter now and then. **The clock runs, whatever they send.**' : 'Strangers send a letter now and then. **The server waits for the rest.**', half: 'Strangers send half a request and stop. **Watch the places.**' }[harm.id];
      return { text, acts: [] };
    }
    if (sick()) return { text: '**Strangers still hold places.** The server waits for letters that may never come.', bad: true, acts: [cure] };
    return { text: ['One request, one pipe. **Every time the phone knocks again.**', 'The pipe stays. The server counts, and **takes one request at a time.**', 'The server reads on and works on several. **The answers leave in order.**', 'Every request has a clock and limits. **The server believes no number.**'][version], acts: [] };
  };
  return live;
}

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => [String(r.broken), r.broken > 0, `${some(r.broken, 'person', 'people')} hurt`];

/* what came of it, in words: { text, bad, go } */
export function verdict({ harm, broken: n, version: v, ben, salt, took, word }) {
  const bad = n > 0;
  if (harm === 'short') {
    if (v === 0) return { go: 1, text: '**Ben gets his list.** v0 takes no uploads at all, and each request has a pipe of its own.' };
    return { bad, go: v < 3 ? v + 1 : null, text: v === 3 ? '**Ben gets an error.** No server can see a wrong length. v3 does not guess what sGET means, and hangs up.' : `**Ben gets an error.** The last letter of "${short(word || 'cakes')}" was counted to his request, and the list is one letter short.` };
  }
  if (harm === 'two') {
    if (salt) return { bad, go: 3, text: '**Ben gets the answer to a hidden request,** and salt is on the list. The server took the last length.' };
    return { bad, go: v === 0 ? 1 : null, text: v === 0 ? '**Turned away.** v0 takes no uploads, so there is no body to hide anything in.' : '**Refused with 400.** The server hangs up, and Ben asks again on a new pipe. He gets the list.' };
  }
  if (harm === 'slow') return n ? { bad, go: v < 2 ? 2 : null, text: v === 1 ? '**Ben and Cem wait for six seconds.** The server makes one picture at a time.' : '**Ben and Cem still wait.** Their answers were ready, but HTTP/1.1 has to send them in order.' } : { go: 1, text: '**Nobody waits for Ana.** Each request has a pipe of its own, and pays a knock for it.' };
  return n ? { bad, go: v < 3 ? 3 : null, text: v === 3 ? '**Dia cannot get in.** Every new letter started the clock again, so it never ran out.' : '**Dia cannot get in.** The server waits for the rest of each request, and has no clock.' } : { text: `**Dia gets in after ${some(took, 'second')}.** The time for the headers ran out, and the server hung up on the strangers.` };
}
