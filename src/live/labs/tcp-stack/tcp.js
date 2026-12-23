/* The small TCP of labs/tcp-stack in the browser, with the same rules as the C code: the hello, the numbers, the
   timer, early segments, three equal answers, the window and the wait at the end. createPair is the network of
   src/wire.c. Nothing here knows about pictures. labs/tcp-stack/tests/page_test.c asks the C code the same
   questions. A segment carries one word, which stands for its hundred bytes. */
export const MSS = 100, BUF = 4096, RTO = 500, WAIT = 600, WINDOW = 800, STEP = 10, DELAY = 100;

/* how: what a mission changed. newest: a repeat carries the newest number. nowait: no wait after the end */
export function createEnd({ version, iss, window = WINDOW, how = {} }) {
  const c = { version, state: 'closed', iss, una: iss, nxt: iss, end: iss + 1, rcv: 0, read: 0, window, peerWindow: 0, closing: false, finIn: false, timer: 0, cwnd: MSS, ssthresh: BUF, same: 0, tries: 0, resent: 0 };
  const words = new Map(), held = new Map(), inbox = [];      // what I send, what came early, what my program has not read
  let out = [];
  const add = (flags, seq, word) => { const s = { flags, seq, ack: c.rcv, window: c.window, len: word === undefined ? 0 : MSS }; if (word !== undefined) s.word = word; out.push(s); return s; };
  const ack = () => add('A', c.nxt);
  const confirm = (n) => { if (n <= c.una || n > c.nxt) return false; for (const k of words.keys()) { if (k >= n) break; words.delete(k); } c.una = n; c.timer = 0; return true; };
  const send = (limit) => { while (c.nxt < c.end) { const flight = c.nxt - c.una; if (flight + MSS > limit && flight > 0) break; add('A', c.nxt, words.get(c.nxt)); c.nxt += MSS; } };
  const resend = () => { c.resent++; add('A', how.newest ? c.nxt : c.una, words.get(c.una)); };

  /* ---------- the hello ---------- */
  function hello(s) {
    if (c.state === 'listen' && s.flags === 'S') { c.rcv = c.read = s.seq + 1; c.peerWindow = s.window; c.nxt = c.iss + 1; c.state = 'syn-rcvd'; add('SA', c.iss); }
    else if (c.state === 'syn-sent' && s.flags === 'SA' && s.ack === c.nxt) { c.rcv = c.read = s.seq + 1; c.peerWindow = s.window; c.una = s.ack; c.state = 'open'; ack(); return false; }
    else if (c.state === 'syn-rcvd' && s.flags.includes('A') && s.ack === c.nxt) { c.una = s.ack; c.state = 'open'; return false; }
    return true;
  }
  /* ---------- taking bytes ---------- */
  const take = (s) => { inbox.push({ word: s.word, key: s.key, seq: c.rcv }); c.rcv += MSS; };
  const data = (s) => {
    if (version === 1) { if (s.seq === c.rcv) take(s); return ack(); }
    if (s.seq >= c.rcv && s.seq - c.rcv < c.window) held.set(s.seq, s);
    while (held.has(c.rcv)) { const h = held.get(c.rcv); held.delete(c.rcv); take(h); }
    ack();
  };
  /* ---------- the window of v3 ---------- */
  const limit = () => (version === 3 ? Math.min(c.cwnd, c.peerWindow) : c.peerWindow);
  const halve = () => { c.ssthresh = Math.max(2 * MSS, Math.floor((c.nxt - c.una) / 2)); c.cwnd = c.ssthresh; };
  const grow = () => { c.cwnd += c.cwnd < c.ssthresh ? MSS : Math.floor(MSS * MSS / c.cwnd); if (c.cwnd > c.peerWindow) c.cwnd = c.peerWindow; };
  const answer = (s) => {
    if (s.ack === c.una && c.una !== c.nxt && !s.len && !s.flags.includes('F')) { if (++c.same === 3) { c.halved = true; halve(); resend(); c.timer = 0; } }
    else if (confirm(s.ack)) { c.same = 0; grow(); }
  };

  const arm = (now) => { if (version < 2 || c.state === 'time-wait') return; if (c.una === c.nxt) c.timer = 0; else if (!c.timer) c.timer = now + RTO; };
  const flush = () => {
    if (!['open', 'fin-wait-1', 'fin-wait-2', 'closing', 'close-wait', 'last-ack', 'time-wait'].includes(c.state)) return;
    if (version === 0) { while (c.nxt < c.end) { add('', 0, words.get(c.nxt)); words.delete(c.nxt); c.nxt += MSS; c.una = c.nxt; } return; }
    send(limit());
    if (c.closing && c.nxt === c.end && (c.state === 'open' || c.state === 'close-wait')) { add('FA', c.nxt++); c.state = c.state === 'open' ? 'fin-wait-1' : 'last-ack'; }
  };
  const last = (now) => { if (version >= 2 && !how.nowait) { c.state = 'time-wait'; c.timer = now + WAIT; } else c.state = 'closed'; };
  const goodbye = (s, now) => {
    if (c.closing && c.una === c.end + 1) { if (c.state === 'fin-wait-1') c.state = 'fin-wait-2'; else if (c.state === 'closing') last(now); else if (c.state === 'last-ack') { c.state = 'closed'; c.timer = 0; } }
    if (!s.flags.includes('F')) return;
    if (c.finIn && s.seq + s.len + 1 === c.rcv) { ack(); if (c.state === 'time-wait') c.timer = now + WAIT; return; }
    if (s.seq + s.len !== c.rcv) return;
    c.rcv++; c.finIn = true; ack();
    if (c.state === 'open') c.state = 'close-wait'; else if (c.state === 'fin-wait-1') c.state = 'closing'; else if (c.state === 'fin-wait-2') last(now);
  };
  const done = () => { const l = out; out = []; return l; };

  /* ---------- what a program calls, each gives back what has to leave ---------- */
  c.listen = () => { c.state = version === 0 ? 'open' : 'listen'; return []; };
  c.connect = (now) => {
    if (c.state !== 'closed') return null;
    if (version === 0) { c.state = 'open'; c.una = c.nxt = c.end; return []; }
    c.state = 'syn-sent'; add('S', c.iss); c.nxt = c.iss + 1; arm(now); return done();
  };
  c.write = (word, now) => { words.set(c.end, word); c.end += MSS; flush(); arm(now); return done(); };
  c.close = (now) => { if (version === 0) { c.state = 'closed'; return []; } c.closing = true; flush(); arm(now); return done(); };
  c.input = (s, now) => {
    if (c.state === 'closed') return [];
    if (version === 0) { if (s.len) take(s); return []; }
    if (['listen', 'syn-sent', 'syn-rcvd'].includes(c.state)) { if (hello(s)) { arm(now); return done(); } }
    else if (s.flags.includes('S')) { ack(); return done(); }
    if (s.flags.includes('S')) { flush(); arm(now); return done(); }
    c.peerWindow = s.window;
    if (s.flags.includes('A')) { if (version === 3) answer(s); else confirm(s.ack); }
    if (s.len) data(s);
    goodbye(s, now); flush(); arm(now); return done();
  };
  c.tick = (now) => {
    if (version < 2) return [];
    if (c.timer && now >= c.timer) {
      c.timer = 0;
      if (c.state === 'time-wait') c.state = 'closed';
      else if (c.state === 'syn-sent') add('S', c.iss);
      else if (c.state === 'syn-rcvd') add('SA', c.iss);
      else if (c.closing && c.una === c.end) { if (++c.tries > 8) { c.state = 'closed'; return done(); } add('FA', c.end); }
      else if (c.una !== c.nxt) { if (version === 3) { halve(); c.cwnd = MSS; c.same = 0; c.timedOut = true; } resend(); }
    }
    arm(now); return done();
  };
  c.readAll = () => inbox.splice(0);
  c.has = (seq) => held.has(seq);
  c.waiting = () => [...held].map(([seq, s]) => ({ seq, word: s.word, key: s.key })).sort((a, b) => a.seq - b.seq);
  c.word = (seq) => words.get(seq);
  c.limit = limit;
  return c;
}

/* two ends and the network between them, as src/wire.c has it. End 0 is Ana, end 1 is Ben.
   faults: [{ from, nth, fate: 'lose' | 'late' | 'copy' }]. gone(from, seg): more that the story wants lost */
export function createPair({ version, faults = [], how = {}, gone = () => false }) {
  const end = [createEnd({ version, iss: 99, how }), createEnd({ version, iss: 499, how })];
  const p = { end, now: 0, way: [], sent: [0, 0], log: [], got: [] };
  const put = (to, seg, after, from) => p.way.push({ id: p.log.length, at: p.now + after, to, seg, left: p.now, from });
  p.send = (from, segs) => {
    for (const seg of segs) {
      const nth = ++p.sent[from], fate = gone(from, seg, p.now) ? 'lose' : faults.find((f) => f.from === from && f.nth === nth)?.fate, entry = { from, seg, at: p.now, fate, nth };
      p.log.push(entry); seg.key = 'd:' + p.log.length;
      if (fate === 'lose') continue;
      put(1 - from, seg, fate === 'late' ? DELAY + 150 : DELAY, from);
      if (fate === 'copy') put(1 - from, seg, DELAY + 40, from);
    }
  };
  const read = () => { for (const r of end[1].readAll()) p.got.push({ ...r, at: p.now }); };
  p.open = () => { end[1].listen(); p.send(0, end[0].connect(p.now) || []); };
  p.write = (word) => p.send(0, end[0].write(word, p.now));
  p.close = (i) => p.send(i, end[i].close(p.now));
  p.step = () => {
    p.now += STEP;
    for (;;) {
      let next = -1; for (let i = 0; i < p.way.length; i++) if (p.way[i].at <= p.now && (next < 0 || p.way[i].at < p.way[next].at)) next = i;
      if (next < 0) break;
      const [a] = p.way.splice(next, 1); p.send(a.to, end[a.to].input(a.seg, p.now)); read();
    }
    for (const i of [0, 1]) p.send(i, end[i].tick(p.now));
    read();
  };
  p.to = (t) => { while (p.now < t) p.step(); return p; };
  return p;
}
