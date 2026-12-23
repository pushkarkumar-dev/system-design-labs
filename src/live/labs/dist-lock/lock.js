/* The four locks and the account behind them, with the same rules as pkg/v0 to pkg/v3 of the lab (check.mjs and the Go
   test tests/page_test.go hold them together). Times are in milliseconds of the simulation.
   Besides what the Go code does, it remembers for the picture which hand holds which key, and which withdrawals are
   still in the balance, so that a lost one can be seen. */
export const TTL = 5000;
export function createBank(version, { ttl = TTL, how = {} } = {}) {
  let now = 0, holder = null, lease = null, last = 0, newest = 0, value = 100, chips = [], serial = 0, spare = 'key0', ids = 0;
  const hands = {}, token = {}, basis = {};
  const free = () => (version === 0 ? holder === null : !lease || now >= lease.ends);
  /* does the lock server still say that this worker has the lock? */
  const has = (w) => (version === 0 ? holder === w : version === 1 ? !!lease && lease.worker === w && now < lease.ends : !!lease && lease.token === token[w] && now < lease.ends);
  /* v2 and v3: the account looks at the number before it gives out or takes a balance */
  const check = (w) => { if (version < 2) return true; if ((token[w] ?? 0) < newest) return false; if (!how.forget) newest = token[w] ?? 0; return true; };
  return {
    version,
    get ttl() { return ttl; }, set ttl(v) { ttl = v; }, get now() { return now; }, get value() { return value; }, get newest() { return newest; }, get last() { return last; }, get chips() { return chips; },
    has, token: (w) => token[w] ?? 0,
    acquire(w) {
      if (!free()) return false;
      if (version === 0) holder = w; else if (version === 1) lease = { worker: w, ends: now + ttl }; else { token[w] = ++last; lease = { token: last, ends: now + ttl }; }
      hands[w] = { id: spare ?? `key${++serial}` }; spare = null; return true;
    },
    read(w) { if (!check(w)) return { ok: false, newest }; basis[w] = { value, chips: chips.slice() }; return { ok: true, value }; },
    save(w, to) {
      if (!check(w)) return { ok: false, newest };
      const from = basis[w] ?? { value, chips }, next = [...from.chips, { id: ++ids, who: w, n: from.value - to }], lost = chips.filter((c) => !next.includes(c));
      chips = next; value = to; return { ok: true, lost };
    },
    release(w) {
      /* how.anyRelease: the script deletes the lock without looking whose it is */
      const ok = how.anyRelease ? !!lease : has(w); const hand = hands[w]; delete hands[w];
      if (ok) { if (version === 0) holder = null; else lease = null; spare = hand?.id ?? spare; }
      return ok;
    },
    sleep(ms) { now += ms; },
    /* the lock server starts again. What it had in its memory is gone. Redis, in v3, goes on */
    restart() { if (version === 3) return; holder = null; lease = null; if (version === 2) last = 0; },
    /* how much of the time of a key is left, 0 to 1. null: it has no time limit */
    left(w) { return version === 0 ? null : has(w) ? Math.max(0, (lease.ends - now) / ttl) : 0; },
    /* the keys that can be seen: in somebody's hand, and the one on the hook */
    keys() {
      const list = Object.entries(hands).map(([w, h]) => ({ id: h.id, on: w, n: version > 1 ? token[w] : null, ring: this.left(w), melted: !has(w) }));
      if (free()) { spare ??= `key${++serial}`; list.push({ id: spare, on: 'hook', n: null, ring: version ? 1 : null, melted: false }); }
      return list;
    },
  };
}
