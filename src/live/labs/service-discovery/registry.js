/* The system of the lab in small: four servers, a registry and a caller, with the same rules as pkg/discovery (v0.go to
   v3.go and sim.go). The time only moves when step() is called. A server id is a number, and an address is a text such
   as '2', or '22' after it has moved. labs/service-discovery/pkg/discovery/page_test.go plays the same runs in Go.

   how: what a mission changed in the code. keep: a name that is known keeps its old entry. gap: watch() reads the list,
   and is only on it a while later. */

export const STEP = 100, BEAT = 10_000, TTL = 30_000, REFRESH = 30_000, SWEEP = 1000, GAP = 1500;

export function createSim({ version = 0, every = STEP, beat = BEAT, ttl = TTL, refresh = REFRESH, how = {}, warm = true, auto = true } = {}) {
  const s = { version, now: 0, down: false, failed: 0, good: 0, beatMs: beat, ttlMs: ttl, refreshMs: refresh, every, how, servers: [], log: [], on: null };
  const say = (what, data) => s.on?.(what, data);
  let board = new Map(), told = null, subscribed = false, connected = false, pending = null, reading = null, turn = 0, list = [], fetched = -Infinity, sent = 0;

  /* ---------- the registry ---------- */
  const lookup = () => [...board.values()].filter((e) => version === 0 || s.now < e.ends).sort((a, b) => a.id - b.id).map(({ id, addr }) => ({ id, addr }));
  function register(id, addr) {
    const old = board.get(id), entry = old && (s.how.keep || old.addr === addr) ? old : { id, addr };
    board.set(id, { id, addr: entry.addr, ends: s.now + s.ttlMs, from: s.now }); if (version === 3) tell();
  }
  function deregister(id) { board.delete(id); if (version === 3) tell(); }
  function tell() {
    const now = lookup(), key = now.map((e) => e.id + ':' + e.addr).join();
    if (told && told.key === key) return; told = { key, list: now };
    if (subscribed) pending = now;
  }
  function sweep() { for (const [id, e] of board) if (version > 0 && s.now >= e.ends) { board.delete(id); say('gone', id); } }

  /* ---------- the connection of v3 ---------- */
  function update(now) { if (now.length) { list = now; say('list', now); } else say('empty'); }
  function watch() {
    if (s.now % SWEEP === 0) {
      sweep(); if (connected) tell();
      if (!connected && !s.down) {
        connected = true; tell(); const first = told.list;
        if (s.how.gap) { reading = { at: s.now + GAP }; update(first); } else { subscribed = true; pending = first; }
      }
    }
    if (reading && s.now >= reading.at) { reading = null; subscribed = true; }
    if (s.down) s.drop();
    if (pending) { update(pending); pending = null; }
  }
  s.drop = () => { connected = false; subscribed = false; pending = null; reading = null; };

  /* ---------- the caller ---------- */
  const next = (from) => (from.length ? from[turn++ % from.length] : null);
  function fetch() {
    fetched = s.now; const ok = !s.down, now = ok ? lookup() : [];
    say('fetch', ok && now.length ? now : null); if (ok && now.length) list = now;
  }
  /* the server for the next request, or why there is none */
  s.pick = () => {
    if (version < 2) return s.down ? { none: 'down' } : next(lookup()) || { none: 'empty' };
    if (version === 2 && (s.now - fetched >= s.refreshMs || !list.length)) fetch();
    return next(list) || { none: 'empty' };
  };
  /* does the request reach a server? Only one that is up and listens at this address */
  s.arrive = (to) => {
    const server = s.servers.find((q) => q.up && q.addr === to.addr), ok = !to.none && !!server;
    if (ok) { s.good++; server.requests++; } else s.failed++;
    s.log.push({ t: s.now, id: to.id ?? 0, addr: to.addr ?? '', ok, why: to.none }); return ok;
  };

  /* ---------- the servers ---------- */
  s.server = (id) => s.servers[id - 1];
  s.add = () => { const id = s.servers.length + 1, server = { id, addr: String(id), up: false, mute: false, requests: 0, next: 0, left: false }; s.servers.push(server); s.start(id, server.addr); return server; };
  s.start = (id, addr = s.server(id).addr) => Object.assign(s.server(id), { up: true, left: false, addr, next: s.now });
  s.crash = (id) => { s.server(id).up = false; };
  s.stop = (id) => { const q = s.server(id); if (!s.down) { deregister(id); say('bye', id); } q.up = false; q.left = true; };
  /* the registry starts again, and has forgotten everything */
  s.restart = () => { board = new Map(); told = null; s.drop(); };
  function heartbeat(q) {
    q.next = s.now + (version === 0 && (s.down || q.mute) ? 0 : s.beatMs);
    if (s.down || q.mute) return say('lost', q.id);
    const before = board.get(q.id)?.ends; register(q.id, q.addr); say('beat', { id: q.id, before });
    if (version === 0) q.next = Infinity;
  }

  s.step = () => {
    s.now += STEP;
    for (const q of s.servers) if (q.up && s.now >= q.next) heartbeat(q);
    if (version === 3) watch();
    if (auto && ++sent * STEP >= s.every) { sent = 0; const to = s.pick(); say('request', { to, ok: s.arrive(to) }); }
  };
  s.run = (ms) => { for (const end = s.now + ms; s.now < end;) s.step(); };
  s.until = (ms, done) => { for (const end = s.now + ms; s.now < end && !done();) s.step(); return done(); };
  /* until a server has just registered again. In v0 it never does */
  s.toBeatOf = (id) => { if (version === 0) return; const q = s.server(id), before = q.next; while (q.next === before) s.step(); };

  /* ---------- what is on the lists ---------- */
  s.entry = (id) => { const e = board.get(id); return e && (version === 0 || s.now < e.ends) ? { addr: e.addr, left: version === 0 ? null : (e.ends - s.now) / s.ttlMs, ms: e.ends - s.now } : null; };
  s.lookup = lookup;
  Object.defineProperties(s, { card: { get: () => (version < 2 ? null : list) }, fetched: { get: () => fetched }, watching: { get: () => subscribed }, reading: { get: () => !!reading } });

  /* like NewSim in Go: four servers, 2.5 seconds apart, and a minute of quiet */
  if (warm) { const on = s.on; for (let i = 0; i < 4; i++) { s.add(); s.run(BEAT / 4); } s.run(60_000); s.failed = 0; s.good = 0; s.log = []; s.on = on; }
  return s;
}
