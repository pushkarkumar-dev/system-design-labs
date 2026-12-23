/* The system itself in small: three nodes, a store and a mailbox, with the rules of labs/distributed-cron/pkg/cron. No pictures.
   Every node looks once for every second, also for those that went by while it was frozen. A look is a generator that stops at
   the two places where the world can get in between: with the letter in its hand, and right after it is out. So a node can freeze
   or die there, exactly as a goroutine can. `how` changes one line, for the missions. */
import { parse } from './when.js';

export const LATE = 3600, NAMES = ['Node 1', 'Node 2', 'Node 3'];

export function createCron({ version = 0, lease = 15, when = '0 9 * * *', start, how = {}, count = 3 }) {
  /* the store: who has the lease and until when, and the last tick that is done */
  const store = {
    holder: null, until: -1, done: null, cut: false,
    hold(i) { if (store.cut) return false; if (store.holder !== i && me.now < store.until) return false; store.holder = i; store.until = me.now + me.lease; return true; },
    last() { store.done ??= me.now; return store.done; },
    note(tick) { if (tick > store.last()) store.done = tick; },
  };
  /* the mailbox takes a key only once. Without a key it takes everything */
  const inbox = {
    full: false, letters: [], thrown: [], known: new Set(),
    send(letter) { if (inbox.full) return false; letter.at = me.now; if (letter.key !== '' && inbox.known.has(letter.key)) { inbox.thrown.push(letter); return true; } inbox.known.add(letter.key); inbox.letters.push(letter); return true; },
  };
  const node = (i) => ({ i, alive: true, frozen: false, trap: false, next: start + 1, run: null, hand: null }), nodes = Array.from({ length: count }, (_, i) => node(i)); let made = 0;
  const letter = (n, tick, key) => ({ id: ++made, tick, key, from: n.i, at: null });

  /* the first tick after the last one that is done. Too old is dropped */
  function due(last, now) { const t = me.when.next(Math.max(last, now - LATE)); return t !== null && t <= now ? t : null; }
  function* send(n, tick, key) { n.hand = letter(n, tick, key); yield 'hand'; const ok = inbox.send(n.hand); n.hand = null; if (ok) yield 'out'; return ok; }
  function* look(n, now) {
    if (me.version === 0) { if (me.when.matches(now)) yield* send(n, now, ''); return; }
    if (me.version === 1) { if (!store.hold(n.i)) return; if (me.when.matches(now)) yield* send(n, now, ''); return; }
    while (store.hold(n.i)) {
      const tick = due(store.last(), now); if (tick === null) return; if (how.noteFirst) store.note(tick);
      const key = me.version === 3 ? `report ${how.keyOfNow ? me.now : tick}` : ''; if (!(yield* send(n, tick, key))) return; store.note(tick);
    }
  }
  /* works until everything up to now is looked at, or until it freezes or dies in the middle */
  function work(n) {
    while (n.alive && !n.frozen && (n.run || n.next <= me.now)) {
      n.run ??= look(n, n.next++); const { value, done } = n.run.next(); if (done) { n.run = null; continue; }
      if (n.trap === value) { n.trap = false; n.frozen = true; }
    }
  }

  const me = {
    born: start, now: start, version, lease, when: parse(when), how, store, inbox, nodes,
    /* one second goes by. Whoever comes after the holder asks first when a lease is free */
    step() { me.now++; const first = store.holder ?? 0; for (let k = 0; k < count; k++) work(nodes[(first + k) % count]); },
    until(t) { while (me.now < t) me.step(); },
    /* nothing happens for a long time: jump there. The holder has kept its lease all the while */
    skip(to) { if (to <= me.now) return; me.now = to; for (const n of nodes) if (n.alive && !n.frozen) n.next = to + 1; if (version0() || store.cut) return; const h = nodes[store.holder ?? 0]; if (h.alive && !h.frozen) store.until = to + me.lease; else if (store.until < to) { const other = nodes.find((n) => n.alive && !n.frozen); if (other) store.hold(other.i); } },
    /* who does the work now: the node with the lease. In v0 all of them do, so the first that is alive */
    leader() { return (me.version && store.holder !== null && me.now < store.until && nodes[store.holder].alive ? nodes[store.holder] : nodes.find((n) => n.alive && !n.frozen)) ?? null; },
    /* it freezes at its next letter: 'hand' with the letter in its hand, 'out' right after it is out */
    trap(i, at = 'hand') { nodes[i].trap = at; }, wake(i, next = false) { const n = nodes[i]; n.trap = next; if (!n.frozen) return; n.frozen = false; work(n); },
    kill(i) { const n = nodes[i]; Object.assign(n, { alive: false, frozen: false, trap: false, run: null, hand: null }); },
    begin(i) { const n = nodes[i]; if (!n.alive) Object.assign(n, node(i), { next: me.now + 1 }); },
    to(v) { if (v >= 2 && me.version < 2) store.done = me.now; me.version = v; for (const n of nodes) if (!n.frozen) n.run = null; },
    letters: (tick) => inbox.letters.filter((l) => l.tick === tick), thrown: (tick) => inbox.thrown.filter((l) => l.tick === tick),
    /* can a report for this tick still come? */
    open: (tick) => tick > me.now || nodes.some((n) => n.hand?.tick === tick || (n.frozen && n.next <= tick)) || (me.version >= 2 && store.last() < tick && tick >= me.now - LATE),
  };
  const version0 = () => me.version === 0;
  return me;
}
