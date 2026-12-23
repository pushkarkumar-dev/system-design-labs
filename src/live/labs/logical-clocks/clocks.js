/* The four clocks of the lab, with the rules of pkg/v0 to pkg/v3, and a group of people who chat with them. No pictures
   here. Time is whole seconds; the lab's code counts milliseconds, and nothing else is different.
   how: what a mission changed. own: v2 takes only the sender's own number. trust: v3 believes every message. */
export const LIMIT = 60, YEAR = 365 * 24 * 3600;    // how far ahead a message may be in v3: MaxAhead in pkg/v3 is the same minute
const FULL = 65535, order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/* one machine: event() stamps something that happens here, receive(stamp) a message that arrives (null: refused). peek() is what it knows now */
export function createClock(version, name, wall, how = {}) {
  if (version === 0) { const event = () => ({ wall: wall(), name }); return { event, receive: event, peek: event }; }
  if (version === 1) { let n = 0; return { event: () => ({ n: ++n, name }), receive: (m) => { n = Math.max(n, m.n) + 1; return { n, name }; }, peek: () => ({ n, name }) }; }
  if (version === 2) {
    const seen = {}, count = () => { seen[name] = (seen[name] || 0) + 1; return { name, seen: { ...seen } }; };
    return { event: count, receive: (m) => { for (const k in m.seen) if (!how.own || k === m.name) seen[k] = Math.max(seen[k] || 0, m.seen[k]); return count(); }, peek: () => ({ name, seen: { ...seen } }) };
  }
  let last = { wall: -Infinity, more: 0, name };
  const next = (s) => (s.more === FULL ? { wall: s.wall + 1, more: 0, name: '' } : { wall: s.wall, more: s.more + 1, name: '' }), latest = (now, ...l) => { let top = { wall: now, more: 0, name: '' }; for (const s of l) if (compare(3, s, top) > 0) top = s; return (last = { ...top, name }); };
  return { event: () => latest(wall(), next(last)), receive: (m) => (m.wall > wall() + LIMIT && !how.trust ? null : latest(wall(), next(last), next(m))), peek: () => last };
}

const sum = (s) => Object.values(s.seen).reduce((a, b) => a + b, 0);
/* the order in the log: below zero means that a stands first */
export function compare(version, a, b) { return [() => order(a.wall, b.wall), () => order(a.n, b.n), () => order(sum(a), sum(b)), () => order(a.wall, b.wall) || order(a.more, b.more)][version]() || order(a.name, b.name); }
/* everything that was known at b was also known at a */
export const knows = (a, b) => Object.keys(b.seen).every((k) => b.seen[k] <= (a.seen[k] || 0));
/* all that the stamps can say about two lines. Only v2 can say 'same': neither could know about the other */
export const relation = (version, a, b) => (version === 2 && !knows(a, b) && !knows(b, a) ? 'same' : compare(version, a, b) < 0 ? 'before' : 'after');
/* how many numbers travel with every message */
export const size = (version, s) => (version === 2 ? Object.keys(s.seen).length : version === 3 ? 2 : 1);
export const clockTime = (t) => { const s = Math.floor(t); return s >= YEAR / 2 ? 'next year' : `${s < 0 ? '-' : ''}${Math.floor(Math.abs(s) / 60)}:${String(Math.abs(s) % 60).padStart(2, '0')}`; };
export const show = (version, s, names) => (version === 1 ? String(s.n) : version === 2 ? names.map((n) => s.seen[n] || 0).join(' ') : clockTime(s.wall) + (s.more ? `+${s.more}` : ''));

/* People who write lines and read them. `ahead`: how wrong the clock of each one is, in seconds. Next to the stamps, `knew` holds
   what the writer really knew, so that a wrong stamp can be told from a right one. record: check.mjs writes down everything that happens */
export function createChat(version, people, { ahead = {}, how = {}, record = null } = {}) {
  const chat = { version, people, now: 0, ahead: { ...ahead }, events: [] }, wall = (p) => Math.floor(chat.now) + (chat.ahead[p] || 0), knew = {}, clocks = {}; let ids = 0;
  const clock = (p) => (clocks[p] ??= createClock(version, p, () => wall(p), how)), at = (p) => record?.push(`clock ${p} ${wall(p)}`);
  function add(who, stamp, more) { const e = { id: ++ids, who, stamp, t: chat.now, knew: new Set([...(knew[who] || []), ...(more.of ? [...more.of.knew, more.of.id] : [])]), text: null, of: null, ...more }; knew[who] = new Set([...e.knew, e.id]); chat.events.push(e); return e; }
  chat.wall = wall; chat.clock = clock; chat.find = (id) => chat.events.find((e) => e.id === id);
  /* to: the line that this one answers, if there is one */
  chat.write = (who, text, to = null) => { at(who); const e = add(who, clock(who).event(), { text, to }); record?.push(`write ${who} ${e.id}`); return e; };
  chat.read = (who, line) => { at(who); const s = clock(who).receive(line.stamp); if (!s) { record?.push(`refuse ${who} ${line.id}`); return null; } const e = add(who, s, { of: line }); record?.push(`read ${who} ${line.id} ${e.id}`); return e; };
  /* n more people join, and Ana reads a hello from each of them */
  chat.joined = 0; chat.crowd = (n) => { at('ana'); record?.push(`crowd ${n}`); for (let i = 0; i < n; i++) clock('ana').receive(createClock(version, `p${++chat.joined}`, () => wall('ana'), how).event()); };
  /* the lines, sorted by their stamps. Two equal stamps can't say which came first: then the later line stands on top */
  chat.log = () => chat.events.filter((e) => e.text).reverse().sort((a, b) => compare(version, a.stamp, b.stamp));
  /* lines that stand above something their writer had read before, and the lowest line that they should stand below */
  chat.wrong = (log = chat.log()) => log.flatMap((e, i) => { const j = log.findLastIndex((o) => e.knew.has(o.id)); return j > i ? [{ line: e, cause: log[j] }] : []; });
  /* v2: lines whose stamp says that the writer did not know something, and he did */
  chat.lies = () => (version !== 2 ? [] : chat.events.filter((e) => e.text).flatMap((e) => { const l = [...e.knew].map(chat.find).filter((o) => o?.text && (e.stamp.seen[o.who] || 0) < o.stamp.seen[o.who]); return l.length ? [{ line: e, cause: l.at(-1) }] : []; }));
  chat.forget = (before) => { chat.events = chat.events.filter((e) => e.t >= before); };
  return chat;
}
