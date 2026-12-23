/* The feature flags of labs/feature-flags/pkg/flags, for the page: the same decisions, the same messages, the same seats.
   There is no network here, and the time is a number of seconds that somebody hands in.
     v0  Everybody: on or off for all.     The app asks every 30 seconds
     v1  For: rules, and a seat from 0 to 99 for everybody.      The app asks every 30 seconds
     v2  For, and the server tells every app at once, over a line that stays open */

/* ---------- SHA-256, because a browser has it only as a promise ---------- */
const K = [], START = []; { const root = (v) => ((v - Math.floor(v)) * 4294967296) | 0; for (let n = 2; K.length < 64; n++) { let prime = true; for (let q = 2; q * q <= n; q++) if (n % q === 0) prime = false; if (prime) { if (START.length < 8) START.push(root(Math.sqrt(n))); K.push(root(Math.cbrt(n))); } } }
export function sha256(text) {
  const bytes = new TextEncoder().encode(text), n = bytes.length, size = (((n + 8) >> 6) + 1) * 64, all = new DataView(new ArrayBuffer(size)), h = [...START], w = new Int32Array(64), turn = (x, b) => (x >>> b) | (x << (32 - b));
  bytes.forEach((b, i) => all.setUint8(i, b)); all.setUint8(n, 128); all.setUint32(size - 4, n * 8);
  for (let at = 0; at < size; at += 64) {
    let [a, b, c, d, e, f, g, last] = h;
    for (let i = 0; i < 64; i++) {
      if (i < 16) w[i] = all.getInt32(at + i * 4); else { const x = w[i - 15], y = w[i - 2]; w[i] = (w[i - 16] + (turn(x, 7) ^ turn(x, 18) ^ (x >>> 3)) + w[i - 7] + (turn(y, 17) ^ turn(y, 19) ^ (y >>> 10))) | 0; }
      const s = (last + (turn(e, 6) ^ turn(e, 11) ^ turn(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0, t = ((turn(a, 2) ^ turn(a, 13) ^ turn(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0; last = g; g = f; f = e; e = (d + s) | 0; d = c; c = b; b = a; a = (s + t) | 0;
    }
    [a, b, c, d, e, f, g, last].forEach((v, i) => { h[i] = (h[i] + v) | 0; });
  }
  return h.map((v) => v >>> 0);
}

/* ---------- who gets it ---------- */
const known = new Map();
/* the first 64 bits of the hash, as one big number, and what is left of it after dividing by 100. 2^32 leaves 96 */
export function seat(user, flag, named = true) { const text = named ? `${user}:${flag}` : user; let s = known.get(text); if (s === undefined) { const [a, b] = sha256(text); known.set(text, s = ((a % 100) * 96 + (b % 100)) % 100); } return s; }
export const everybody = (flag) => flag.on;
export function rulesFor(flag, user, named = true) { for (const r of flag.rules) if (r.users ? r.users.includes(user) : user !== '' && seat(user, flag.name, named) < r.percent) return r.on; return flag.on; }
/* how far the light reaches: from this seat on it is dark */
export const reach = (flag) => (!flag ? 0 : flag.on && !flag.rules.length ? 100 : flag.rules.find((r) => r.percent)?.percent ?? 0);

/* ---------- the server ---------- */
export const WAITING = 16, PING = 15, PATIENCE = 45;                 // changes that a line can hold, seconds between two signs of life, seconds of silence until an app hangs up
export function createStore() {
  const flags = new Map(), log = [], lines = new Set(), s = { flags, log, up: true };
  const hangUp = (line) => { line.open = false; lines.delete(line); };
  s.edit = (name, who, change, time = 0) => {
    const old = flags.get(name) || null, now = { name, on: false, rules: [], ...old, ...change }, entry = { time, who, name, old, new: now }; log.push(entry); flags.set(name, now);
    for (const line of lines) if (line.queue.length < WAITING) line.queue.push(entry); else hangUp(line); return entry;
  };
  s.all = () => [...flags.values()].sort((a, b) => (a.name < b.name ? -1 : 1));
  s.watch = () => { const line = { queue: [], open: true, dead: false }; lines.add(line); return { now: s.all(), line }; };
  s.leave = (line) => hangUp(line); s.stop = () => { s.up = false; for (const l of [...lines]) hangUp(l); }; s.start = () => { s.up = true; }; s.listeners = () => lines.size;
  return s;
}

/* ---------- the client in an app ---------- */
export function createApp({ version, store, named = true, patience = PATIENCE }) {
  const a = { version, copy: new Map(), line: null, heard: 0, next: 0, asked: 0, why: null };
  const replace = (all) => { a.copy = new Map(all.map((f) => [f.name, f])); };
  a.flag = (name) => a.copy.get(name); a.decide = version ? (flag, user) => rulesFor(flag, user, named) : everybody;
  a.on = (name, user) => { const flag = a.copy.get(name); return !!flag && a.decide(flag, user); };
  /* v0, v1: one question for all flags. Without an answer, everything stays as it is */
  a.refresh = () => { a.asked++; if (!store.up) return false; replace(store.all()); return true; };
  /* v2: call the server. The first message has all flags */
  a.call = (time) => { a.asked++; if (!store.up) return false; const { now, line } = store.watch(); replace(now); a.line = line; a.heard = time; a.ping = time + PING; return true; };
  a.lose = () => { if (a.line) a.line.dead = true; };         // a router on the way has forgotten the line. No message says so
  /* what comes over the line until `time`. Gives back what happened: change, quiet (we hung up), broken (the server hung up) */
  a.hear = (time) => {
    const l = a.line, got = []; if (!l) return got;
    if (!l.dead) { for (const c of l.queue.splice(0)) { if (c.new) a.copy.set(c.name, c.new); else a.copy.delete(c.name); a.heard = time; got.push('change'); } while (time >= a.ping) { a.heard = Math.max(a.heard, a.ping); a.ping += PING; } if (!l.open) { a.line = null; got.push('broken'); } }
    if (a.line && time - a.heard >= patience) { store.leave(l); a.line = null; got.push('quiet'); } return got;
  };
  return a;
}

/* ---------- the audience of the demo: 500 people, and person i uses app i % 3 ---------- */
export const PEOPLE = Array.from({ length: 500 }, (_, i) => `user-${i}`), CHECKOUT = 'new-checkout', DARK = 'dark-mode', ORDER = 60;     // everybody buys once in 60 seconds
/* The apps of the page, in the order in which they ask: the demo asks for app 1 first, then 2, then 0 */
export const APPS = [{ k: 'web', name: 'Web', of: 1 }, { k: 'phone', name: 'Phone', of: 2 }, { k: 'tablet', name: 'Tablet', of: 0 }];
export const crowd = APPS.map((a) => PEOPLE.filter((_, i) => i % 3 === a.of));
export const count = (app, k, name = CHECKOUT) => crowd[k].filter((u) => app.on(name, u)).length;
