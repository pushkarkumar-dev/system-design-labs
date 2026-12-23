/* The four limiters of labs/rate-limiter in the browser, with the same rules as the Go code. The clock is passed in, in
   milliseconds. Nothing here knows about pictures. labs/rate-limiter/pkg/ratelimit/page_test.go asks the real limiters the
   same questions, and compares every answer. */
export const LIMIT = 10, MINUTE = 60000, COUNTERS = 61;      // ten tries a minute; v2 and v3 have 61 counters, one for each second
export const second = (ms) => Math.floor(ms / 1000);

/* what all doors of v3 share: the counters, second by second */
export const createRedis = () => ({ windows: new Map(), off: false });

/* One door. how: what a mission changed in the code. lid: false leaves out "b.level = min(b.level, t.full)",
   lock: false opens the lock before anybody has looked. open: what v3 does when Redis is silent */
export function createDoor(version, { limit = LIMIT, how = {}, redis = null, open = true } = {}) {
  const token = MINUTE / limit, full = token * limit, door = { version, limit, token, full, open }; let known = new Map(), minute = -1;
  const no = (wait) => ({ ok: false, left: 0, wait }), yes = (left) => ({ ok: true, left, wait: 0 });
  const window = (key) => { const all = redis ? redis.windows : known; if (!all.has(key)) all.set(key, new Map()); return all.get(key); };
  /* v2.go sum(): how many in the last 60 seconds, and the oldest second that counts */
  const sum = (key, sec) => { let used = 0, oldest = sec; for (const [s, n] of window(key)) if (sec - s < COUNTERS) { used += n; oldest = Math.min(oldest, s); } return [used, oldest]; };
  const bucket = (key, now) => { if (!known.has(key)) known.set(key, { level: full, last: now }); return known.get(key); };

  /* Allow() has two halves: look if there is a place, and count the one who takes it */
  function look(key, now) {
    if (version === 0) { const m = Math.floor(now / MINUTE); if (m > minute) { minute = m; known.clear(); } const used = known.get(key) || 0; return used >= limit ? no((m + 1) * MINUTE - now) : yes(limit - used - 1); }
    if (version === 1) { const b = bucket(key, now); b.level += now - b.last; if (how.lid !== false) b.level = Math.min(b.level, full); b.last = now; return b.level < token ? no(token - b.level) : yes(Math.floor((b.level - token) / token)); }
    if (redis?.off) return { ok: door.open, left: 0, wait: 0, silent: true };
    const [used, oldest] = sum(key, second(now)); return used >= limit ? no((oldest + COUNTERS) * 1000 - now) : yes(limit - used - 1);
  }
  function count(key, now) {
    if (version === 0) known.set(key, (known.get(key) || 0) + 1); else if (version === 1) bucket(key, now).level -= token; else { const w = window(key), s = second(now); w.set(s, (w.get(s) || 0) + 1); }
  }
  door.allow = (key, now) => { const a = look(key, now); if (a.ok && !a.silent) count(key, now); return a; };
  /* n tries in the same moment. With the lock one waits for the other. Without it all of them look first, and count then */
  door.together = (key, now, n) => { if (how.lock !== false) return Array.from({ length: n }, () => door.allow(key, now)); const all = Array.from({ length: n }, () => look(key, now)); for (const a of all) if (a.ok) count(key, now); return all; };
  door.restart = () => { known = new Map(); minute = -1; };
  /* what it would say now, without counting anybody */
  door.peek = look;

  /* for the picture: how many it has counted, how full its glass is (in ms), and how far back it can see */
  door.used = (key, now) => (version === 0 ? (Math.floor(now / MINUTE) > minute ? 0 : known.get(key) || 0) : version === 1 ? 0 : sum(key, second(now))[0]);
  door.level = (key, now) => { if (version !== 1) return 0; const b = known.get(key); if (!b) return full; const l = b.level + now - b.last; return how.lid === false ? l : Math.min(l, full); };
  door.reach = (now) => (version === 0 ? Math.floor(now / MINUTE) * MINUTE : version === 1 ? null : (second(now) - COUNTERS + 1) * 1000);
  return door;
}

/* the judge: the most that got in within any 60 seconds, and when the first and the last of them came. The latest place, if there are several */
export function worst(times, span = MINUTE) {
  const t = [...times].sort((a, b) => a - b); let first = 0, best = { n: 0, from: 0, to: 0 };
  for (let i = 0; i < t.length; i++) { while (t[i] - t[first] >= span) first++; if (i - first + 1 >= best.n) best = { n: i - first + 1, from: t[first], to: t[i] }; }
  return best;
}
/* 63000 is 1:03 */
export const clock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
