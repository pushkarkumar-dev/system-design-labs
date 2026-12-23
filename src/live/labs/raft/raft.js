/* Five servers that agree on one list: the four versions of labs/raft in small. It follows the Go code rule by rule and
   rolls the same dice in the same order, so a run on the page is a run of the real code, message by message. check.mjs
   writes such runs down, and labs/raft/tests/page_test.go repeats them.

   A server has no clock and no wire of its own: step() lets one millisecond pass for all of them. No pictures in here. */
export const HEARTBEAT = 50, ELECTION = [150, 300];       // ms: a leader says "I am here", and how long a server waits for that
export const COMMAND = 0, ANSWER = 1, ASKS = 2, VOTE = 3, APPEND = 4, APPENDED = 5, INSTALL = 6;       // kinds of messages, as in Go
export const FOLLOWER = 0, CANDIDATE = 1, LEADER = 2;

/* mulberry32: the same seed gives the same numbers here and in Go */
export function dice(seed) { let s = seed >>> 0; return (n) => { s = (s + 0x6D2B79F5) >>> 0; let x = Math.imul(s ^ s >>> 15, s | 1); x ^= x + Math.imul(x ^ x >>> 7, x | 61); return ((x ^ x >>> 14) >>> 0) % n; }; }

/* what a safe command does. TAKE: the first one gets it, and everybody later hears who that was */
export function run(data, cmd) { const [word, key, ...rest] = cmd.split(' '), value = rest.join(' '); if (word === 'SET' || (word === 'TAKE' && !data.get(key))) data.set(key, value); if (word === 'DEL') data.delete(key); return data.get(key) || ''; }

/* ---------- one server ---------- */
class Server {
  constructor(id, c) {
    const saved = c.version > 1 ? c.disks[id] : null; Object.assign(this, { id, c, term: saved?.term ?? 0, votedFor: saved?.votedFor ?? 0, log: saved ? saved.log.slice() : [{ term: 0, cmd: '', id: 0 }], snapshot: { index: 0, term: 0, data: new Map() }, data: new Map(), committed: 0, role: FOLLOWER, leader: 0, votes: new Set(), next: [], match: [] });
    if (saved?.snapshot.index) { this.snapshot = saved.snapshot; this.data = new Map(this.snapshot.data); this.committed = this.snapshot.index; } this.clock = this.timeout();
  }
  timeout() { this.wait = ELECTION[0] + this.c.roll(ELECTION[1] - ELECTION[0] + 1); return this.wait; }
  save() { if (this.c.version > 1) { this.c.disks[this.id] = { term: this.term, votedFor: this.votedFor, log: this.log.slice(), snapshot: this.snapshot }; this.saved = this.c.now; } }
  tick() { if (--this.clock > 0) return; if (this.role === LEADER) this.heartbeat(); else this.startElection(); }
  receive(m) {
    if (m.term > this.term) this.newTerm(m.term);
    if (m.kind === ASKS) this.onRequestVote(m); else if (m.kind === VOTE) this.onVote(m); else if (m.kind === APPEND) this.onAppend(m); else if (m.kind === INSTALL) this.onSnapshot(m); else if (m.kind === APPENDED) this.onAppended(m); else if (m.kind === COMMAND) this.onCommand(m);
  }
  send(to, m) { this.c.send({ ...m, from: this.id, to, term: this.term }); }
  sendAll(m) { for (const p of this.c.others(this.id)) this.send(p, m); }

  /* who leads */
  newTerm(term) { if (this.role === LEADER) this.clock = this.timeout(); this.term = term; this.votedFor = 0; this.role = FOLLOWER; this.leader = 0; this.save(); }
  startElection() { this.term++; this.role = CANDIDATE; this.votedFor = this.id; this.votes = new Set([this.id]); this.clock = this.timeout(); this.save(); this.sendAll({ kind: ASKS, lastIndex: this.last(), lastTerm: this.termAt(this.last()) }); }
  onRequestVote(m) { const yes = m.term === this.term && (!this.c.version || this.c.how.vote === false || this.knowsEnough(m)) && (!this.votedFor || this.votedFor === m.from); if (yes) { this.votedFor = m.from; this.save(); this.clock = this.timeout(); } this.send(m.from, { kind: VOTE, yes }); }
  knowsEnough(m) { const mine = this.termAt(this.last()); return m.lastTerm !== mine ? m.lastTerm > mine : m.lastIndex >= this.last(); }
  onVote(m) { if (this.role !== CANDIDATE || m.term !== this.term || !m.yes) return; this.votes.add(m.from); if (this.votes.size > this.c.n / 2) this.lead(); }
  lead() {
    this.role = LEADER; this.leader = this.id; this.since = this.c.now; if (!this.c.version) return this.heartbeat();
    this.next = Array(this.c.n + 1).fill(this.last() + 1); this.match = Array(this.c.n + 1).fill(0); this.log.push({ term: this.term, cmd: '', id: 0 }); this.save(); this.heartbeat();
  }
  heartbeat() { this.clock = HEARTBEAT; if (!this.c.version) return this.sendAll({ kind: APPEND }); for (const p of this.c.others(this.id)) this.sendLog(p); }

  /* the log */
  onCommand(m) {
    if (this.role !== LEADER) return this.send(0, { kind: ANSWER, id: m.id, leader: this.leader }); const e = { term: this.term, cmd: m.cmd, id: m.id }; this.log.push(e);
    if (!this.c.version) { this.committed = this.last(); return this.answer(e, this.run(e)); } this.save(); for (const p of this.c.others(this.id)) if (this.next[p] === this.last()) this.sendLog(p);
  }
  /* the judge hears about every command that is run: id of the request => its place in the list */
  run(e) { if (e.cmd) this.c.confirmed.set(e.id, this.committed); return run(this.data, e.cmd); }
  answer(e, value) { this.send(0, { kind: ANSWER, id: e.id, yes: true, value }); }
  sendLog(p) {
    const prev = this.next[p] - 1; if (prev < this.snapshot.index) return this.send(p, { kind: INSTALL, snapshot: this.snapshot });
    this.send(p, { kind: APPEND, prevIndex: prev, prevTerm: this.termAt(prev), entries: this.log.slice(this.slot(prev + 1), this.slot(prev + 1) + this.c.perMessage), commit: this.committed });
  }
  follow(m) { this.role = FOLLOWER; this.leader = m.from; this.clock = this.timeout(); }
  onAppend(m) {
    if (m.term < this.term) return this.send(m.from, { kind: APPENDED, index: 0 }); this.follow(m); if (!this.c.version) return; let at = m.prevIndex;
    if (at >= this.snapshot.index && this.termAt(at) !== m.prevTerm) return this.send(m.from, { kind: APPENDED, index: Math.min(this.last(), at - 1) });
    for (const e of m.entries) { at++; if (at > this.snapshot.index && this.termAt(at) !== e.term) { this.log.length = this.slot(at); this.log.push(e); } }
    if (m.entries.length && this.c.how.save !== false) this.save(); this.commit(Math.min(m.commit, at)); this.send(m.from, { kind: APPENDED, yes: true, index: at });
  }
  onAppended(m) {
    if (this.role !== LEADER || m.term !== this.term || !this.c.version) return; const p = m.from; if (!m.yes) { this.next[p] = m.index + 1; return this.sendLog(p); }
    if (m.index < this.next[p]) return; this.next[p] = m.index + 1; this.match[p] = Math.max(this.match[p], m.index); this.countCopies(); if (this.next[p] <= this.last()) this.sendLog(p);
  }
  countCopies() { for (let i = this.last(); i > this.committed; i--) if (this.safe(i)) return this.commit(i); }
  copies(i) { return 1 + this.c.others(this.id).filter((p) => this.match[p] >= i).length; }
  safe(i) { return this.copies(i) > this.c.n / 2 && this.termAt(i) === this.term; }
  commit(to) { while (this.committed < to) { this.committed++; const e = this.log[this.slot(this.committed)], value = this.run(e); if (this.role === LEADER) this.answer(e, value); } if (this.c.version > 2 && this.slot(this.committed) >= this.c.snapshotEvery) this.startFrom({ index: this.committed, term: this.termAt(this.committed), data: new Map(this.data) }); }

  /* snapshots */
  startFrom(s) { const rest = this.termAt(s.index) === s.term ? this.log.slice(this.slot(s.index + 1)) : []; this.log = [{ term: s.term, cmd: '', id: 0 }, ...rest]; this.snapshot = s; this.save(); }
  onSnapshot(m) { if (m.term < this.term) return this.send(m.from, { kind: APPENDED, index: 0 }); this.follow(m); const s = m.snapshot; if (s.index > this.committed) { this.data = new Map(s.data); this.committed = s.index; this.startFrom(s); } this.send(m.from, { kind: APPENDED, yes: true, index: s.index }); }

  last() { return this.snapshot.index + this.log.length - 1; }
  slot(i) { return i - this.snapshot.index; }
  termAt(i) { return i < this.snapshot.index || i > this.last() ? 0 : this.log[this.slot(i)].term; }
}

/* ---------- the room around them: wires, plugs, customers, one clock ---------- */
export class Cluster {
  /* how: what a mission took out of the code. { vote: false }: everybody votes for everybody. { save: false }: a copy stays in memory */
  constructor(version, { n = 5, seed = 1, delay = 10, jitter = 10, loss = 0, perMessage = 64, snapshotEvery = 1000, how = {} } = {}) {
    Object.assign(this, { version, n, seed, delay, jitter, loss, perMessage, snapshotEvery, how, now: 0, roll: dice(seed), ids: Array.from({ length: n }, (_, i) => i + 1), servers: Array(n + 1).fill(null), disks: Array(n + 1).fill(null), knew: [], flying: [], cuts: new Set(), requests: [], posted: 0, confirmed: new Map() }); this.startAll();
  }
  others(id) { return this.ids.filter((p) => p !== id); }
  get up() { return this.servers.filter(Boolean); }

  step() {
    this.now++; while (this.flying.length && this.flying[0].arrives <= this.now) { const f = this.flying.shift(), s = this.servers[f.to]; if (s && !f.lost) s.receive(f); }
    for (const s of this.servers) s?.tick();
  }
  /* let time pass until something has happened, at most so many ms. Says if it has */
  until(come, ms = 5000) { for (let i = 0; i < ms; i++) { if (come(this)) return true; this.step(); } return !!come(this); }
  pass(ms) { for (let i = 0; i < ms; i++) this.step(); return this; }

  send(m) {
    if (!m.to) { const r = this.requests[m.id - 1]; if (r?.waits && r.to === m.from) { r.waits = false; r.answer = m; r.at = this.now; } return; }
    const lost = this.roll(100) < this.loss, time = this.delay + this.roll(this.jitter + 1), cut = this.isCut(m.from, m.to), f = { ...m, no: ++this.posted, fresh: m.kind === APPENDED && this.servers[m.to]?.match[m.from] < m.index, sent: this.now, arrives: this.now + Math.max(1, time), lost: lost || cut, cut }; let i = this.flying.length; while (i && this.flying[i - 1].arrives > f.arrives) i--; this.flying.splice(i, 0, f); this.onsend?.(f);
  }
  isCut(a, b) { return this.cuts.has(`${Math.min(a, b)}-${Math.max(a, b)}`); }
  cut(a, b) { this.cuts.add(`${Math.min(a, b)}-${Math.max(a, b)}`); for (const f of this.flying) if ((f.from === a && f.to === b) || (f.from === b && f.to === a)) f.lost = f.cut = true; }
  join(a, b) { this.cuts.delete(`${Math.min(a, b)}-${Math.max(a, b)}`); }
  /* cut every wire between these servers and all others */
  split(group) { for (const a of group) for (const b of this.ids) if (!group.includes(b)) this.cut(a, b); }
  heal() { this.cuts.clear(); }

  start(id) { if (!this.servers[id]) this.servers[id] = new Server(id, this); }
  stop(id) { this.knew[id] = this.servers[id]?.committed ?? this.knew[id]; this.servers[id] = null; for (const r of this.requests) if (r.waits && r.to === id) r.waits = false; }
  startAll() { for (const id of this.ids) this.start(id); }
  stopAll() { for (const id of this.ids) this.stop(id); }

  /* the leader with the newest term. An old one can be there too, if it does not know yet that it was replaced */
  get leader() { return this.up.filter((s) => s.role === LEADER).reduce((a, b) => (a && a.term > b.term ? a : b), null); }
  ask(id, cmd) { const r = { id: this.requests.length + 1, to: id, cmd, answer: null, waits: !!this.servers[id], since: this.now }; this.requests.push(r); if (r.waits) { this.servers[id].receive({ kind: COMMAND, from: 0, to: id, term: 0, id: r.id, cmd }); } return r; }

  /* the cluster as it is now, for a picture that is drawn later */
  copy() { const like = (o, more) => Object.assign(Object.create(Object.getPrototypeOf(o)), o, more); return like(this, { servers: this.servers.map((s) => s && like(s, { log: s.log.slice(), match: [...s.match], votes: new Set(s.votes) })), disks: [...this.disks], knew: [...this.knew], flying: [...this.flying], requests: this.requests.map((r) => ({ ...r })), cuts: new Set(this.cuts) }); }

  /* the judge: every command that a server has run was promised to somebody. Does this server have it? */
  has(s, id) { const i = this.confirmed.get(id); return i <= s.snapshot.index || (i <= s.last() && s.log[s.slot(i)].id === id); }
  /* requests with an OK that this server knows nothing about */
  missing(s) { return this.requests.filter((r) => r.answer?.yes && !this.has(s, r.id)); }
}
