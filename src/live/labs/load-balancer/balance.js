/* The load balancer of labs/load-balancer/pkg/lb in small: the four versions (lb.go, v0.go to v3.go) and the simulation of
   three servers and their clients (sim.go), with the same rules in the same order. check.mjs holds it against the Go code.
   Times are in ms. How long a request takes, when a visitor gives up and how long a server rests are settings of this
   simulation. `how` is what a mission has changed in the code. */
export const STEP = 5, WORKERS = 4, WORK = 100, TIMEOUT = 1000, REST = 5000, FAILS = 5, SAVES = .2, COINS = 10;

export function createSim({ version = 0, maxFails = FAILS, maxCoins = COINS, how = {} } = {}) {
  const lid = how.lid !== false, servers = [0, 1, 2].map((i) => ({ i, open: 0, fails: 0, out: false, testing: false, testAt: 0, dead: false, errors: 0, work: WORK, got: 0, owed: 0, working: [], waiting: [] }));
  const sim = { version, servers, now: 0, good: 0, failed: 0, second: 0, asked: 0, coins: lid ? maxCoins : 10000, maxFails, maxCoins, turn: 0, last: null };
  let ids = 0, news = [];
  const tell = (what, r, more) => news.push({ what, r, server: r?.server?.i, ...more });

  /* ---------- the balancer: who gets the next one? ---------- */
  const inTurn = () => { const first = sim.turn % 3; sim.turn++; return [...servers.slice(first), ...servers.slice(0, first)]; };
  const take = (list) => { let best = null; for (const s of list) if (!best || s.open < best.open) best = s; if (best) best.open++; return best; };
  const without = (list, one) => list.filter((s) => s !== one);
  const notOut = () => inTurn().filter((s) => !s.out);
  const test = () => { for (const s of servers) if (s.out && s.open === 0 && sim.now >= s.testAt) { s.testing = true; s.open++; return s; } return null; };
  function pick() {
    if (version === 0) { const s = servers[sim.turn % 3]; sim.turn++; s.open++; return s; }
    if (version < 3) return take(inTurn());
    sim.coins = lid ? Math.min(sim.coins + SAVES, sim.maxCoins) : sim.coins + SAVES; return test() || take(notOut());
  }
  function again(failed) {
    if (version < 2) return null;
    if (version === 2) return how.same ? take(inTurn()) : take(without(inTurn(), failed));
    if (sim.coins < 1) return null; sim.coins--; return take(without(notOut(), failed));
  }
  function done(s, good) {
    s.open--;
    if (version < 3 || (s.out && !s.testing)) return;
    s.testing = false;
    if (good) { if (s.out) tell('mended', null, { server: s.i }); s.fails = 0; s.out = false; }
    else { s.fails++; if (s.fails >= sim.maxFails) { if (!s.out) tell('blown', null, { server: s.i }); s.out = true; s.testAt = sim.now + REST; } }
  }

  /* ---------- the simulation ---------- */
  function send(to, r) {
    if (!to) { sim.failed++; tell('nobody', r); return; }
    r.server = to; to.got++; r.sent = sim.now; sim.last = to.i; tell('sent', r);
    if (to.dead) { end(r, false); return; }
    to.waiting.push(r);
  }
  function end(r, good) {
    if (r.over) return; r.over = true; const server = r.server, out = server.testing;
    done(server, good); tell(good ? 'good' : 'bad', r, { test: out });
    if (good) sim.good++; else if (r.second) sim.failed++; else secondTry(r);
  }
  function secondTry(r) {
    const other = again(r.server); if (other) sim.second++;
    send(other, { id: r.id, second: true, from: r.server.i, over: false });
  }
  function answer(s, r) { if (r.over) return true; s.owed += s.errors; if (s.owed < 1) return true; s.owed--; return false; }
  function work(s) {
    const ended = []; s.working = s.working.filter((r) => r.ends > sim.now || (ended.push(r), false));
    for (const r of ended) { end(r, answer(s, r)); tell('left', r); }
    while (s.waiting.length && s.working.length < WORKERS) { const r = s.waiting.shift(); r.ends = sim.now + s.work; s.working.push(r); }
    for (const r of [...s.working, ...s.waiting]) if (sim.now - r.sent >= TIMEOUT) end(r, false);
  }

  return Object.assign(sim, {
    /* 5 ms pass. After that a new visitor asks, when `ask` says so */
    step(ask) {
      sim.now += STEP; for (const s of servers) work(s);
      if (ask) { sim.asked++; const to = pick(), r = { id: ++ids, second: false, over: false, test: !!to?.testing }; send(to, r); }
    },
    crash(i) { const s = servers[i]; s.dead = true; const inside = [...s.working, ...s.waiting]; s.working = []; s.waiting = []; for (const r of inside) end(r, false); },
    revive(i) { servers[i].dead = false; },
    /* all that has happened since the last call */
    take() { const l = news; news = []; return l; },
    /* requests inside a server, the oldest first, also those that nobody waits for */
    inside: (i) => [...servers[i].working, ...servers[i].waiting],
  });
}
