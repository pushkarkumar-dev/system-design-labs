/* The cache of the page, with the rules of labs/kv-cache/src: v0 and v1 are the plain map of v0.rs, v2 has a limit (v2.rs),
   v3 writes a log as well (v3.rs). Nobody in here looks at a clock: the caller says what time it is, in milliseconds.

     run(['SET', 'soup', '4.50', 'PX', '300000'], now)     one command as a client sends it. Gives 'OK', the value, null, 1 or 0
     fallen                                                the dishes that had to go because the shelf was full: { key, value, end, over }
     limit(places, now)                                    another number of places
     lines                                                 v3: the log. Each line is a command, too: { id, words }
     kill(), open(now)                                     the memory is gone, and what a restart makes of the log

   left, nodel: what a mission took out of v3 */
export function createCache({ version = 0, places = 6, left = false, nodel = false } = {}) {
  const cache = { version, places, lines: [], fallen: [] }, over = (s, now) => s.end !== null && now >= s.end; let slots = new Map(), uses = 0, printed = 0;

  const free = () => { const taken = new Set([...slots.values()].map((s) => s.cell)); let i = 0; while (taken.has(i)) i++; return i; };
  /* v2.rs, make_room: a key that is over, or else the one with the oldest last use */
  function makeRoom(now) {
    let first = null; for (const [key, s] of slots) { const alive = !over(s, now); if (!first || (alive === first.alive ? s.use < first.s.use : !alive)) first = { key, alive, s }; }
    slots.delete(first.key); return { key: first.key, value: first.s.value, end: first.s.end, over: !first.alive };
  }
  function put(key, value, end, now, most) { let gone = null; if (!slots.has(key) && slots.size >= most) gone = makeRoom(now); uses++; slots.set(key, { value, end, from: now, use: uses, cell: slots.get(key)?.cell ?? free() }); return gone; }
  function get(key, now) { const s = slots.get(key); if (!s) return null; if (over(s, now)) { slots.delete(key); return null; } uses++; s.use = uses; return s.value; }
  function del(key, now) { const s = slots.get(key); slots.delete(key); return !!s && !over(s, now); }
  function expire(key, end, now) { const s = slots.get(key); if (!s || over(s, now)) return false; s.end = end; return true; }
  const print = (...words) => { if (version > 2) cache.lines.push({ id: printed++, words }); };

  /* command.rs. `most` and `log`: a restart runs the lines of the log again, without a limit and without writing them again */
  function run(words, now, most = version > 1 ? cache.places : Infinity, log = true) {
    const [name, key, value, unit, time] = words; if (name === 'GET') return get(key, now); if (name === 'DEL') { const there = del(key, now); if (there && log && !nodel) print('DEL', key); return +there; }
    if (name === 'PEXPIREAT') { const there = expire(key, +value, now); if (there && log) print('PEXPIREAT', key, value); return +there; }
    const end = unit === undefined ? null : unit === 'PXAT' ? +time : now + +time * (unit === 'EX' ? 1000 : 1), gone = put(key, value, end, now, most);
    if (gone) { cache.fallen.push(gone); if (log) print('DEL', gone.key); } if (log) print('SET', key, value, ...(end === null ? [] : left ? ['PX', String(end - now)] : ['PXAT', String(end)])); return 'OK';
  }
  cache.run = (words, now) => run(words, now);
  cache.kill = () => { slots = new Map(); uses = 0; };
  /* v3.rs, open: all lines from the first to the last. Then what is over goes, and what is too much. Gives the keys that were too much */
  cache.open = (now) => {
    cache.kill(); if (version < 3) return []; for (const l of cache.lines) run(l.words, now, Infinity, false);
    return cache.limit(cache.places, now);
  };
  /* v2.rs, limit: what is over goes first, then the keys with the oldest use. v3 writes each of those down */
  cache.limit = (most, now) => {
    cache.places = most; if (version < 2) return []; for (const [key, s] of slots) if (over(s, now)) slots.delete(key);
    const old = [...slots].sort(([, a], [, b]) => a.use - b.use), gone = old.slice(0, Math.max(0, old.length - most)).map(([key]) => key); for (const key of gone) { slots.delete(key); print('DEL', key); } return gone;
  };
  /* for the picture: what is there, in the order of the last use (v2, v3) or each in the place where it landed (v0, v1) */
  cache.list = (now) => { const l = [...slots].map(([key, s]) => ({ key, value: s.value, end: s.end, over: over(s, now), rest: s.end === null ? 1 : Math.max(0, Math.min(1, (s.end - now) / Math.max(1, s.end - s.from))), use: s.use, cell: s.cell })); return version > 1 ? l.sort((a, b) => b.use - a.use).map((d, i) => ({ ...d, cell: i })) : l.sort((a, b) => a.cell - b.cell); };
  cache.peek = (key, now) => { const s = slots.get(key); return s && !over(s, now) ? s.value : null; };
  Object.defineProperty(cache, 'size', { get: () => slots.size });
  return cache;
}

/* resp.rs: a command as bytes, and back. parse gives null as long as a part of it is still on its way */
export const encode = (words) => `*${words.length}\r\n` + words.map((w) => `$${w.length}\r\n${w}\r\n`).join('');
export function parse(bytes) {
  const line = (at, sign) => { const end = bytes.indexOf('\n', at); if (end < 0) return null; if (bytes[at] !== sign) throw new Error(`expected '${sign}'`); return [+bytes.slice(at + 1, end), end + 1]; };
  let l = line(0, '*'); if (!l) return null; const words = []; let [count, at] = l; while (count--) { l = line(at, '$'); if (!l) return null; const [len, start] = l; if (bytes.length < start + len + 2) return null; words.push(bytes.slice(start, start + len)); at = start + len + 2; } return { words, length: at };
}
