/* The code of the lab in JavaScript, line by line: labs/gossip/pkg/swim/v0.go to v3.go and sim.go.
   The chance is the same too. pcg() is Go's generator, so one seed plays one and the same run here and in the lab.
   check.mjs and page_test.go compare them, down to the last message and the last byte.
   Time is in milliseconds. A line is [status, incarnation], and it is never changed, only replaced. */
export const ALIVE = 0, SUSPECT = 1, DEAD = 2, WORDS = ['alive', 'suspect', 'dead'];
export const GOSSIP = 500, FANOUT = 3, CHECK = 1000, ANSWER = 200, HELPERS = 2, OBJECT = 5000, MAX_NEWS = 8, LIST = 10_000, TICK = 50, STEP = 10, PIECE = 20;

/* ---------- Go's random numbers: PCG with DXSM, from math/rand/v2 ---------- */
const M64 = (1n << 64n) - 1n, M128 = (1n << 128n) - 1n, MUL = (2549297995355413924n << 64n) | 4865540595714422341n, INC = (6364136223846793005n << 64n) | 1442695040888963407n;
export function pcg(seed) {
  let state = BigInt(seed) << 64n;
  const uint64 = () => { state = (state * MUL + INC) & M128; let hi = state >> 64n; const lo = state & M64; hi ^= hi >> 32n; hi = (hi * 0xda942042e4dd58b5n) & M64; hi ^= hi >> 48n; return (hi * (lo | 1n)) & M64; };
  const below = (n) => { const N = BigInt(n); if ((N & (N - 1n)) === 0n) return Number(uint64() & (N - 1n)); let x = uint64() * N; if ((x & M64) < N) { const least = ((1n << 64n) - N) % N; while ((x & M64) < least) x = uint64() * N; } return Number(x >> 64n); };
  return { uint64, below, float: () => Number((uint64() << 11n & M64) >> 11n) / 2 ** 53, shuffle: (a) => { for (let i = a.length - 1; i > 0; i--) { const j = below(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; } };
}

/* ---------- v0: a node sends its whole list to three others ---------- */
function gossipNode(addr, send, rng) {
  const members = new Map(), n = { addr, members, next: -Infinity }; let names = [];
  n.put = (a, line) => { if (!members.has(a)) { names.push(a); names.sort(); } members.set(a, line); };
  n.join = (seed) => { if (!members.has(seed)) n.put(seed, [ALIVE, 0]); };
  n.list = () => names.map((a) => [a, members.get(a)]);
  n.pick = (count, except) => rng.shuffle(names.filter((a) => a !== addr && a !== except)).slice(0, count);
  n.gossip = n.tick = (now) => { if (now < n.next) return; n.next = now + GOSSIP; const news = n.list(); for (const peer of n.pick(FANOUT)) send(peer, { kind: 'list', news }); };
  n.receive = (now, m) => { for (const [a, line] of m.news || []) if (!members.has(a)) n.put(a, line); };
  n.join(addr); return n;
}

/* ---------- v1: are you there? ---------- */
function checker(n, send, how) {
  let target = '', seq = 0, asked = -Infinity, helped = false;
  return {
    get target() { return target; }, get asked() { return asked; }, get helped() { return helped; },
    next(now) {
      const waited = now - asked; let silent = '';
      if (waited >= CHECK) { silent = target; asked = now; helped = false; target = ''; seq++; for (const t of n.pick(1)) { target = t; send(t, { kind: 'ping', seq }); } } else if (waited >= ANSWER && target && !helped && !how.alone) { helped = true; for (const h of n.pick(HELPERS, target)) send(h, { kind: 'ask', target, seq }); }
      return silent;
    },
    receive(m) {
      if (m.kind === 'ping') send(m.from, { kind: 'ack', for: m.for, seq: m.seq });
      else if (m.kind === 'ask') send(m.target, { kind: 'ping', for: m.from, seq: m.seq });
      else if (m.kind === 'ack' && m.for) send(m.for, { kind: 'ack', seq: m.seq });
      else if (m.kind === 'ack' && m.seq === seq) target = '';
    },
  };
}
function checkNode(addr, send, rng, how) {
  const n = gossipNode(addr, send, rng), check = n.check = checker(n, send, how);
  const hear = (a, line) => { if (a === addr) return; const old = n.members.get(a); if (!old || line[0] > old[0]) n.put(a, line); };
  n.tick = (now) => { const silent = check.next(now); if (silent) hear(silent, [DEAD, 0]); n.gossip(now); };
  n.receive = (now, m) => { for (const [a, line] of m.news || []) hear(a, line); check.receive(m); };
  return n;
}

/* ---------- v2: a suspect may object ---------- */
function suspectNode(addr, send, rng, how) {
  const n = gossipNode(addr, send, rng), check = n.check = checker(n, send, how), since = n.since = new Map();
  n.look = (now) => {
    const found = [], silent = check.next(now), line = n.members.get(silent); if (line && line[0] === ALIVE) found.push([silent, [SUSPECT, line[1]]]);
    for (const a of [...since.keys()].sort()) if (now - since.get(a) >= OBJECT) found.push([a, [DEAD, n.members.get(a)[1]]]);
    return found;
  };
  n.hear = (now, a, line) => {
    const old = n.members.get(a) || [ALIVE, 0], newer = line[1] > old[1], worse = line[1] === old[1] && (how.again ? line[0] >= old[0] : line[0] > old[0]); if (n.members.has(a) && !newer && !worse) return false;
    if (a === addr) { if (how.proud) return false; line = [ALIVE, line[1] + 1]; }
    n.put(a, line); if (!how.clock) since.delete(a); if (line[0] === SUSPECT) since.set(a, now); return true;
  };
  n.tick = (now) => { for (const [a, line] of n.look(now)) n.hear(now, a, line); n.gossip(now); };
  n.receive = (now, m) => { for (const [a, line] of m.news || []) n.hear(now, a, line); check.receive(m); };
  return n;
}

/* ---------- v3: only the news, on the questions and answers that go out anyway ---------- */
function newsNode(addr, wire, rng, how) {
  let rumors = [], seed = '', askNext = -Infinity;
  const old = (r) => r.told >= (how.once ? 1 : 3 * (32 - Math.clz32(n.members.size)));
  const send = (to, m) => {
    const news = [...(m.news || [])], you = n.members.get(to) || [ALIVE, 0]; if (you[0] !== ALIVE && !how.silent) news.push([to, you]);
    rumors.sort((a, b) => a.told - b.told); for (const r of rumors.slice(0, MAX_NEWS)) { r.told++; news.push([r.addr, r.line]); } rumors = rumors.filter((r) => !old(r)); wire(to, { ...m, news });
  };
  const n = suspectNode(addr, send, rng, how), join = n.join, spread = (a) => { rumors = rumors.filter((r) => r.addr !== a); rumors.push({ addr: a, line: n.members.get(a), told: 0 }); }, learn = (now, a, line) => { if (n.hear(now, a, line)) spread(a); };
  n.rumors = () => rumors; n.join = (s) => { join(s); seed = s; askNext = -Infinity; };
  n.tick = (now) => { for (const [a, line] of n.look(now)) learn(now, a, line); if (now < askNext) return; askNext = now + LIST; let from = n.pick(1); if (seed) { askNext = now + CHECK; from = [seed]; } for (const peer of from) send(peer, { kind: 'list?' }); };
  n.receive = (now, m) => {
    if (!n.members.has(m.from) && !how.deaf) learn(now, m.from, [ALIVE, 0]);
    if (m.kind === 'list') { seed = ''; for (const [a, line] of m.news || []) if (n.hear(now, a, line) && a === addr) spread(addr); return; }
    for (const [a, line] of m.news || []) learn(now, a, line);
    if (m.kind === 'list?') { const all = n.list(); for (let i = 0; i < all.length; i += PIECE) wire(m.from, { kind: 'list', news: all.slice(i, i + PIECE) }); return; }
    n.check.receive(m);
  };
  return n;
}
const NODES = [gossipNode, checkNode, suspectNode, newsNode];

/* the bytes of a message as JSON, without writing it */
const digits = (v) => (v < 10 ? 1 : String(v).length), heavy = ([a, [s, i]]) => 38 + a.length + WORDS[s].length + digits(i);
export function weigh(m) { let b = 11 + m.kind.length; if (m.seq) b += 7 + digits(m.seq); if (m.target) b += 12 + m.target.length; if (m.for) b += 9 + m.for.length; if (m.news?.length) { b += 10 + m.news.length - 1; for (const l of m.news) b += heavy(l); } return b; }

/* ---------- a whole cluster ---------- */
/* how: one line of the code is another one. watch(what, ...): what happens, for the picture */
export function createSim({ version = 0, size = 8, seed = 1, travel = 10, how = {}, watch = null } = {}) {
  const rng = pcg(seed), order = [], nodes = new Map(), S = { now: 0, version, loss: 0, travel, reach: null, sent: 0, bytes: 0, longest: 0, order, nodes, get flying() { return flying; } }; let flying = [], id = 0;
  const running = () => order.filter((a) => nodes.get(a).up);
  function send(from, to, m) {
    const size = weigh(m), late = travel + STEP * rng.below(3); S.sent++; S.bytes += size; S.longest = Math.max(S.longest, size);
    const lost = rng.float() < S.loss || !!(S.reach && !S.reach(from, to)), f = { id: ++id, from, to, left: S.now, arrives: S.now + late, m: { ...m, from }, size, lost }; watch?.('send', f); if (!lost) flying.push(f);
  }
  function start(addr) {
    const mine = pcg(rng.uint64()), node = NODES[version](addr, (to, m) => send(addr, to, m), mine, how);
    for (const s of order) if (s !== addr && nodes.get(s)?.up) { node.join(s); break; }
    nodes.set(addr, { node, starts: S.now + rng.below(CHECK * 1e6) / 1e6, up: true, paused: false, inbox: [] });
  }
  const receive = (to, f) => { const n = nodes.get(to), before = watch ? new Map(n.node.members) : null; n.node.receive(S.now, f.m); if (watch) { const news = []; for (const [a, line] of n.node.members) if (before.get(a) !== line) news.push(a); watch('arrive', f, news); } };
  function step() {
    S.now += STEP; const old = flying; flying = [];
    for (const f of old) { const n = nodes.get(f.to); if (S.now < f.arrives) flying.push(f); else if (!n?.up) watch?.('nobody', f); else if (!n.paused) receive(f.to, f); else if (n.inbox.length < 200) n.inbox.push(f); }
    if (S.now % TICK === 0) for (const a of order) { const n = nodes.get(a); if (n.up && !n.paused && S.now >= n.starts) n.node.tick(S.now); }
  }
  const says = (who, about) => nodes.get(who).node.members.get(about);
  const count = (about, status) => running().filter((w) => w !== about && says(w, about)?.[0] === status).length;
  /* how many lines do not tell the truth */
  const wrong = () => { let c = 0; for (const w of running()) for (const a of order) if (w !== a && says(w, a)?.[0] !== (nodes.get(a).up ? ALIVE : DEAD)) c++; return c; };
  const right = () => { const lists = running().length; return order.every((a) => (nodes.get(a).up ? count(a, ALIVE) === lists - 1 : count(a, DEAD) === lists)); };
  Object.assign(S, {
    running, says, count, wrong, right, step,
    add() { const addr = `cache.${String(order.length + 1).padStart(2, '0')}:7946`; order.push(addr); start(addr); return addr; },
    restart: start, crash: (a) => { nodes.get(a).up = false; }, pause: (a) => { nodes.get(a).paused = true; },
    resume(a) { const n = nodes.get(a), box = n.inbox; n.paused = false; n.inbox = []; for (const f of box) receive(a, f); },
    run(ms) { S.until(ms, () => false); },
    until(limit, done) { const began = S.now; while (S.now - began < limit) { if ((S.now - began) % (10 * STEP) === 0 && done()) return S.now - began; step(); } return done() ? limit : -1; },
  });
  for (let i = 0; i < size; i++) S.add();
  return S;
}
