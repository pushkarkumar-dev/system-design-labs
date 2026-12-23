/* The log of labs/kafka-lite in the browser, with the same rules as the Go code: which messages survive a crash, how many
   a search steps over, who may save the place of a group. Nothing here knows about pictures.
   labs/kafka-lite/pkg/broker/page_test.go does the same things with the real code and compares. */

export const HEAD = 16;                                  // bytes of a record before its content
const some = (list, fn) => { for (let i = list.length - 1; i >= 0; i--) if (fn(list[i])) return list[i]; return null; };

/* One tape: v0 a list in memory, v1 one file, v2 many files with an index. v3 uses v2 for each partition.
   how: { version, flush: messages that wait for one flush, bytes: a file of this size takes no more, index: messages for one entry } */
export function createTape(how) {
  const tape = { files: [], next: 0, flushed: 0, count: 0 }, last = () => tape.files.at(-1), add = (base) => tape.files.push({ base, no: tape.count++, list: [], bytes: 0, index: [] }); add(0);
  tape.start = () => tape.files[0].base;
  tape.all = () => tape.files.flatMap((f) => f.list);
  /* the messages from number n on, the newest part of a long tape */
  tape.tail = (n) => { const out = []; for (let i = tape.files.length - 1; i >= 0; i--) { const l = tape.files[i].list, from = Math.max(0, n - tape.files[i].base); if (from < l.length) out.unshift(...l.slice(from)); if (tape.files[i].base <= n) break; } return out; };
  tape.flush = () => { tape.flushed = tape.next; };
  tape.append = (text, more = {}) => {
    if (how.version > 1 && last().bytes >= how.bytes) { tape.flush(); add(tape.next); }
    const f = last(), m = { n: tape.next++, text, ...more }; if (how.version > 1 && f.list.length % how.index === 0) f.index.push(m.n); f.list.push(m); f.bytes += HEAD + text.length;
    if (how.version && tape.next - tape.flushed >= how.flush) tape.flush(); return m;
  };
  /* where a search begins, and how many messages it steps over before it is there. null: there is no such number */
  tape.find = (n) => {
    if (n < tape.start() || n > tape.next) return null; if (!how.version) return { file: 0, from: n, steps: 0 };
    const f = some(tape.files, (x) => x.base <= n), from = how.version > 1 ? some(f.index, (x) => x <= n) ?? f.base : f.base; return { file: f.base, from, steps: n - from };
  };
  tape.read = (from, max) => (from < tape.start() || from > tape.next ? null : tape.tail(from).slice(0, max));
  /* v2: whole files go, and only when everything in them comes before n */
  tape.drop = (n) => { const gone = []; while (tape.files.length > 1 && tape.files[1].base <= n) gone.push(tape.files.shift()); return gone; };
  /* the program is dead: v0 loses its list. Whatever went into a file is with the operating system already */
  tape.kill = () => { if (how.version) { tape.flush(); return []; } const gone = tape.all(); tape.files = []; tape.next = tape.flushed = 0; add(0); return gone; };
  /* no power: what was not flushed is gone. That is always the end of the last file, and a torn record is cut off there */
  tape.plug = () => { if (!how.version) return tape.kill(); const f = last(), gone = f.list.filter((m) => m.n >= tape.flushed); f.list = f.list.filter((m) => m.n < tape.flushed); f.index = f.index.filter((n) => n < tape.flushed); f.bytes = f.list.reduce((s, m) => s + HEAD + m.text.length, 0); tape.next = tape.flushed; return gone; };
  return tape;
}

/* v3: tapes, and groups of readers with a saved place on each tape. The clock comes from outside.
   how: also { partitions, timeout: ms, anybody: true leaves out the check who may save } */
export function createBroker(how, now) {
  const tapes = Array.from({ length: how.partitions }, () => createTape(how)), broker = { tapes, notes: [], members: [], places: {}, saved: 0 };
  /* whoever was silent for too long is out. Every question comes through here */
  const group = () => { broker.members = broker.members.filter((m) => now() - m.seen <= how.timeout); return broker.members; };
  broker.join = (id) => { group().push({ id, seen: now() }); };
  broker.beat = (id) => { const m = group().find((x) => x.id === id); if (m) m.seen = now(); return !!m; };
  broker.owns = (id, p) => { const l = group(); return l.length > 0 && l[p % l.length].id === id; };
  broker.mine = (id) => tapes.map((_, p) => p).filter((p) => broker.owns(id, p));
  /* save the place of the group. What comes before it is flushed first, or a pulled plug could take it */
  broker.save = (id, p, place) => {
    if (!how.anybody && !broker.owns(id, p)) return 'not yours'; if (place < 0 || place > tapes[p].next) return 'no such place';
    if (place > tapes[p].flushed) tapes[p].flush(); broker.places[p] = place; broker.notes.push({ n: broker.saved++, p, place }); return 'ok';
  };
  broker.place = (p) => broker.places[p] ?? tapes[p].start();
  /* a new process knows nobody. The places come back from their own tape */
  broker.restart = () => { broker.members = []; };
  return broker;
}
