/* Four phones, one gateway, one room. The rules are those of the code in labs/websocket-gateway: who holds the lock, what fits into
   a queue, when a ping goes out, when the gateway hangs up, and what somebody gets who comes back. check.mjs writes down what the
   phones hear here, and a Go test plays the same script with the real gateways (pkg/trouble/page_test.go).

   Seconds are seconds of the room. The code knows no time for the way of a message, so up, hop, take and down are zero there.
   On the page they are settings, and everything can be seen. */
export const PING = 30, WAIT = 10, QUEUE = 256, SHELF = 100, TOKEN = 300;

/* how: what a mission has changed in the code. deaf: nobody calls HangUpAfter. patient: tell has no default */
export function createRoom({ version = 1, queue = QUEUE, shelf = SHELF, up = 0, hop = 0, take = 0, down = 0, how = {}, first = 0 } = {}) {
  const r = { version, queue, shelf, t: 0, phones: [], lines: [], members: [], last: 0, history: [], task: null, cart: null, door: [], flights: [], lost: 0, news: [], said: [] };
  let ids = first; const EPS = 1e-6, late = (at) => r.t >= at - EPS, tell = (what, x) => r.news.push([what, x]);
  const phone = (user) => r.phones.find((p) => p.user === user), here = () => r.members.map((l) => l.user), reads = (l) => l.phone.line === l && l.phone.state === 'ok';

  /* ---------- under the lock of the room: one at a time. yield says what it waits for ---------- */
  const wait = (s) => { const end = r.t + s; return () => late(end); }, room = (l) => () => l.queue.length < r.queue || !l.open;
  function* carry(event) {
    for (const l of [...r.members]) {
      r.cart = { event, line: l }; if (hop) yield wait(hop);
      if (version === 0) { l.hand = { event, at: r.t }; yield () => !l.hand || !l.open; }          // conn.Write waits until the line has taken it
      else { if (how.patient) yield () => l.queue.length < r.queue; put(l, event); }
    } r.cart = null;
  }
  function put(l, event) { if (l.queue.length < r.queue) l.queue.push(event); else { r.lost++; l.missed.push(event); tell('lost', { line: l, event }); } }
  function* say(l, text, key) {
    const event = { id: `m${key}`, key, event: 'message', user: l.user, text }; if (version > 2) { event.number = ++r.last; r.history.push(event); while (r.history.length > r.shelf) r.history.shift(); }
    r.cart = { event, line: l }; tell('said', event); if (hop) yield wait(hop); yield* carry(event); l.busy = false; tell('told', event);
  }
  const card = (event, user) => ({ id: `${event[0]}${++ids}`, event, user, here: here(), number: version > 2 ? r.last : undefined });
  function* join(l) {
    if (version < 3) { r.members.push(l); yield* carry(card('joined', l.user)); return; }
    for (const e of [...r.history]) if (e.number > l.seen) { yield () => l.queue.length < r.queue; l.queue.push(e); l.again++; if (hop) yield wait(hop); }
    const i = r.members.findIndex((m) => m.phone === l.phone); if (i < 0) { r.members.push(l); yield* carry(card('joined', l.user)); return; }
    close(r.members[i]); r.members[i] = l; const back = card('joined', l.user); yield () => l.queue.length < r.queue; l.queue.push(back);    // the others never notice
  }
  function* leave(l) { const i = r.members.indexOf(l); if (i < 0) return; r.members.splice(i, 1); const gone = card('left', l.user); tell('left', gone); yield* carry(gone); }
  /* true when something has moved */
  function lock() {
    if (!r.task) { r.task = r.door.shift() || null; if (!r.task) return false; r.task.run = r.task.start(); r.task.until = null; }
    if (r.task.until && !r.task.until()) return false; const { value, done } = r.task.run.next(); if (done) { r.task = null; r.cart = null; } else r.task.until = value; return true;
  }

  /* ---------- the lines ---------- */
  function close(l) { if (!l.open) return; Object.assign(l, { open: false, hand: null, queue: [], up: [] }); r.flights = r.flights.filter((f) => f.line !== l || f.event); r.door.push({ kind: 'leave', line: l, start: () => leave(l) }); tell('closed', l); }
  function dial(p, seen) {
    const l = { id: ++ids, user: p.user, phone: p, open: true, queue: [], hand: null, up: [], busy: false, heard: [], known: null, missed: [], again: 0, last: r.t, ping: r.t + PING, tick: false, seen }; r.lines.push(l); p.line = l; p.over = false;
    if (version > 2) l.queue.push({ id: `t${++ids}`, event: 'token' }); r.door.push({ kind: 'join', line: l, start: () => join(l) }); return l;
  }
  function hear(l, e) {
    if (e.event === 'token') { l.phone.token = r.t; return; } l.heard.push(e); l.phone.chat.push(e); if (l.known === null || (e.event === 'message' && e.number === l.known + 1)) l.known = e.number ?? 0; tell('heard', { line: l, event: e });
  }
  function serve(l) {
    let moved = false; const m = l.up[0]; if (m && !l.busy && late(m.due)) { l.up.shift(); l.busy = true; l.last = r.t; r.door.push({ kind: 'say', line: l, text: m.text, key: m.key, start: () => say(l, m.text, m.key) }); moved = true; }
    if (version > 1 && late(l.ping)) { l.tick = true; l.ping += PING; }                          // the clock of send. It keeps one tick, as in Go
    if (version && !l.hand && (l.tick || l.queue.length)) { l.hand = l.tick ? { ping: true, at: r.t } : { event: l.queue.shift(), at: r.t }; if (l.hand.ping) l.tick = false; moved = true; }
    if (l.hand && reads(l) && late(l.hand.at + take)) { r.flights.push({ ...l.hand, line: l, from: r.t, due: r.t + down }); l.hand = null; moved = true; }
    if (version > 1 && !how.deaf && late(l.last + PING + WAIT)) { tell('silent', l); close(l); moved = true; } return moved;
  }
  function land() {
    const f = r.flights.find((x) => late(x.due)); if (!f) return false; r.flights.splice(r.flights.indexOf(f), 1); const l = f.line;
    if (f.pong) { l.last = r.t; tell('pong', l); } else if (f.ping) { if (version > 2) l.phone.token = r.t; r.flights.push({ pong: true, line: l, from: r.t, due: r.t + up }); } else hear(l, f.event); return true;
  }
  const settle = () => { for (let moved = true; moved;) { moved = land(); for (const l of r.lines) if (l.open && serve(l)) moved = true; if (lock()) moved = true; } };

  /* ---------- what happens to the phones ---------- */
  Object.assign(r, {
    phone, settle, ids: () => ids,
    enter: (user) => { const p = { user, state: 'ok', line: null, chat: [], token: null, over: false }; r.phones.push(p); return dial(p, Infinity); },
    say: (user, text) => { const l = phone(user).line, key = ++ids; l.up.push({ text, key, from: r.t, due: r.t + up }); r.said.push({ key, user, text, at: r.t }); return key; },
    /* nothing gets through to the phone, and nothing comes from it. An empty battery looks exactly the same */
    tunnel: (user, state = 'tunnel') => { phone(user).state = state; },
    light: (user) => { const p = phone(user); p.state = 'ok'; p.over = !!p.line && !p.line.open; },
    /* the phone hangs up, as it should */
    cut: (user) => { const p = phone(user), l = p.line; p.old = l; p.line = null; if (l) close(l); },
    /* the phone dials again, and nobody has closed the old line. In v3 it shows its token and says what it has seen */
    back: (user) => { const p = phone(user), old = p.line || p.old; p.state = 'ok'; if (version < 3 || p.token === null) return dial(p, Infinity); if (r.t >= p.token + TOKEN - EPS) return null; return dial(p, old?.known ?? 0); },
    tick: (dt) => { for (let left = dt; left > EPS;) { const s = Math.min(.1, left); r.t += s; left -= s; settle(); } },
    take: () => { const l = r.news; r.news = []; return l; },
    /* run until something is true, at most `long` seconds. The stories wait like this */
    until: (yes, long = 120) => { for (let i = 0; i < long * 10 && !yes(); i++) r.tick(.1); return yes(); },
  }); return r;
}
