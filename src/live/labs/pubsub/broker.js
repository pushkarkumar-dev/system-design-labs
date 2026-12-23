/* The broker of the lab in small, with the rules of labs/pubsub/pkg/pubsub: v0 calls each reader in turn, v1 gives each
   one a tube, v2 an inbox where a message stays until it is done, v3 lets one message of each key go at a time.
   Around it: three football matches that score goals, and three readers that show the scores. No pictures here.
   The clock is w.t in seconds. check.mjs writes down what the broker did, and labs/pubsub/pkg/pubsub/page_test.go
   asks the Go code to do the same. */
export const PAUSES = [1, 2, 4], ANSWER = 10, TRIES = 4, LIMIT = 4, LATE = 5;
export const MATCHES = ['Blue', 'Orange', 'Green'];
export const READERS = [{ id: 'app', name: 'App', short: 'App', work: 1 }, { id: 'paper', name: 'Newspaper', short: 'Paper', work: 3 }, { id: 'bar', name: 'Bar', short: 'Bar', work: 1 }];
/* how the score of a match goes on, one side scoring after the other */
const SIDES = 'hhahaahah';
export const scoreAt = (n) => { if (!n) return '0:0'; const k = (n - 1) % SIDES.length + 1, home = [...SIDES.slice(0, k)].filter((c) => c === 'h').length; return `${home}:${k - home}`; };

/* ---------- the broker ---------- */
/* firstDue and firstOfItsKey are the two ways to pick, v2.go and v3.go */
const firstDue = (items, now) => items.find((m) => m.due <= now + 1e-9) || null;
export function firstOfItsKey(items, now) {
  const busy = new Set();
  for (const m of items) {
    if (busy.has(m.key)) continue;
    if (m.due <= now + 1e-9) return m;
    if (m.key !== '') busy.add(m.key);
  }
  return null;
}

export function createBroker({ version, limit = LIMIT, how = {} }) {
  const b = { version, limit, full: 'drop' };
  b.box = () => ({ items: [], dead: [], dropped: 0, delivered: 0, retried: 0, left: false });
  /* a copy goes in. false: there is no room, and the sender has to wait */
  b.put = (box, m) => {
    if (box.left && !how.stuck) return true;
    if (!box.left && box.items.length < b.limit) { box.items.push({ ...m, try: 0, due: 0 }); return true; }
    if (b.full === 'drop' && !box.left) { box.dropped++; return 'dropped'; }
    return false;
  };
  b.pull = (box, now) => {
    if (b.version === 1) return box.items.shift() || null;
    const pick = b.version === 3 ? firstOfItsKey : firstDue;
    for (;;) {
      const m = pick(box.items, now); if (!m) return null;
      if (m.try === TRIES) { bury(box, m); continue; }
      m.try++; if (m.try > 1) box.retried++; m.due = now + ANSWER; return { ...m };
    }
  };
  const bury = (box, m) => { box.items.splice(box.items.indexOf(m), 1); box.dead.push({ ...m }); };
  const answer = (box, m, then) => { const it = box.items.find((x) => x.id === m.id && x.try === m.try); if (!it) return false; then(it); return true; };
  b.ack = (box, m) => answer(box, m, (it) => { box.items.splice(box.items.indexOf(it), 1); box.delivered++; });
  b.retry = (box, m, now) => answer(box, m, (it) => {
    if (it.try === TRIES) return bury(box, it);
    it.due = now + PAUSES[it.try - 1];
    /* the second mission: a goal that failed goes to the end of the line */
    if (how.toBack) { box.items.splice(box.items.indexOf(it), 1); box.items.push(it); }
  });
  return b;
}

/* ---------- the matches and the readers ---------- */
export function createWorld({ version = 1, full = 'drop', how = {}, limit = LIMIT } = {}) {
  const broker = createBroker({ version, limit, how }); broker.full = full;
  const readers = READERS.map((r) => ({ ...r, box: broker.box(), hands: null, away: 0, failNext: 0, shows: MATCHES.map(() => ({ n: 0, old: false, missed: 0, score: '0:0' })) }));
  const w = { t: 0, version, broker, readers, goals: MATCHES.map(() => 0), times: MATCHES.map(() => []), pipe: [], sender: null, floor: [], lost: 0, back: 0, late: 0, ids: 0, events: [], log: [], how };
  const shown = (r, match) => r.shows[match];
  /* a reader shows a wrong score: an old one that came late, one with a goal missing for good, or one that is far behind */
  w.wrong = (r, match) => { const s = shown(r, match), next = w.times[match][s.n]; return s.old || s.missed > s.n || (next !== undefined && w.t - next > LATE + 1); };
  w.goal = (match, more = {}) => {
    const n = ++w.goals[match], m = { id: `g${++w.ids}`, match, key: String(match), n, score: scoreAt(n), at: w.t, ...more }; w.times[match].push(w.t);
    w.pipe.push(m); w.events.push(['goal', m]); return m;
  };
  const lose = (r, m) => { const s = shown(r, m.match); s.missed = Math.max(s.missed, m.n); w.lost++; w.events.push(['lost', r.id, m]); };
  const show = (r, m) => {
    const s = shown(r, m.match);
    if (m.n < s.n) { s.old = true; w.back++; w.events.push(['back', r.id, m]); }
    else { s.old = false; s.n = m.n; w.events.push(['shown', r.id, m]); }
    s.score = m.score;
    if (r.id !== 'paper' && w.t - m.at > LATE) w.late++;
  };
  /* the sender: one goal after the other, one reader after the other */
  function send() {
    for (;;) {
      if (!w.sender) { if (!w.pipe.length) return; w.sender = { m: w.pipe.shift(), i: 0, calling: false, waits: false }; }
      const s = w.sender;
      while (s.i < readers.length) {
        const r = readers[s.i];
        if (version === 0) {
          if (s.calling) return;
          if (r.box.left) { s.i++; continue; }
          if (r.hands || r.away > w.t) return;
          r.hands = { m: s.m, since: w.t, work: r.work }; s.calling = true; return;
        }
        const ok = broker.put(r.box, s.m);
        if (ok === false) { s.waits = r.id; return; }
        if (ok === 'dropped') { w.floor.push({ r: r.id, m: s.m, at: w.t }); lose(r, s.m); }
        s.waits = false; s.i++;
      }
      w.sender = null;
    }
  }
  function finish(r) {
    const { m } = r.hands; r.hands = null;
    const fails = (m.bad && r.id === 'paper') || r.failNext > 0; if (r.failNext > 0) r.failNext--;
    if (version === 0) { if (w.sender) { w.sender.calling = false; w.sender.i++; } if (fails || m.gone) lose(r, m); else show(r, m); return; }
    if (!fails) { if (version > 1) { if (!broker.ack(r.box, m)) return; } show(r, m); return; }
    if (version === 1) return lose(r, m);
    const dead = r.box.dead.length; broker.retry(r.box, m, w.t);
    w.events.push([r.box.dead.length > dead ? 'dead' : 'retry', r.id, m]);
  }
  w.crash = (r, seconds = 6) => {
    r.away = w.t + seconds; if (!r.hands) return;
    if (version === 0) { r.hands.m = { ...r.hands.m, gone: true }; return; }
    const { m } = r.hands; r.hands = null; if (version === 1) lose(r, m);
  };
  w.leave = (r) => { r.box.left = true; r.hands = null; if (version === 0 && w.sender && readers[w.sender.i] === r) { w.sender.calling = false; w.sender.i++; } };
  w.step = (dt) => {
    w.t += dt; send();
    for (const r of readers) {
      if (r.box.left || r.away > w.t) continue;
      if (r.hands && w.t >= r.hands.since + r.hands.work - 1e-9) finish(r);
      if (!r.hands && version > 0) { const m = broker.pull(r.box, w.t); if (m) r.hands = { m, since: w.t, work: r.work }; }
    }
    send();
    w.floor = w.floor.filter((f) => w.t - f.at < 4);
  };
  w.run = (seconds) => { for (let i = 0; i < Math.round(seconds / .1); i++) w.step(.1); };
  /* run until something is true, at most `max` seconds */
  w.until = (test, max = 60) => { for (let i = 0; i < max / .1; i++) { if (test()) return true; w.step(.1); } return test(); };
  return w;
}
