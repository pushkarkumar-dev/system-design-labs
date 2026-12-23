/* The server in small: doors, bytes behind them, workers, and every walk to the kernel. The rules are those of the four
   servers in labs/io-model/src: who waits where, what is read in one go, when a door rings, and what has to be asked for.
   check.mjs writes down what happens here, and tests/page_test.c plays the same events with the real servers.

   One connection is one door. How long a walk takes, how slowly a client takes a big answer and the parts of that answer
   are settings. Seconds are seconds of this simulation. */
export const DOORS = 40, PART = 4096, SHORT = 80, LONG = 8192, PIECES = 4, STACK = 512 * 1024, CROWD = 10000;

/* how: what a mission has changed in the code. once: the worker reads only once. norest: nobody asks to be told of room */
export function createDoors({ version = 1, how = {}, walk = .25, drain = 1, slow = 2.4 } = {}) {
  const w = { version, t: 0, conns: [], front: [], workers: [], list: [], batch: [], orders: [], pending: [], done: [], walks: { accept: 0, read: 0, write: 0, wait: 0 }, total: 0, answered: 0, woken: 0, events: [], crowd: false, ids: 0 };
  const EPS = 1e-9, after = (s) => { const end = w.t + s; return () => w.t >= end - EPS; }, news = (...x) => w.events.push(x);
  const count = (me, kind) => { w.walks[kind]++; w.total++; news('walk', me.key, kind); };
  /* a walk that comes back only when there is something for it */
  function* call(me, kind, ready) { count(me, kind); if (!ready()) { me.stuck = kind; yield ready; me.stuck = null; w.woken++; } yield walk; }
  const take = (c) => { const n = Math.min(c.inbox, PART); c.inbox -= n; c.got += n; };
  const finish = (c) => { c.state = 'done'; c.doneAt = w.t; w.answered++; news('answer', c.id); };
  const busy = (c) => { if (c.big) { c.room = false; c.freeAt = w.t + drain; } };

  /* ---------- v0 and v1: calls that wait ---------- */
  function* stay(me, c) {
    while (c.got < c.need) { yield* call(me, 'read', () => c.inbox > 0); take(c); }
    count(me, 'write'); if (c.big) { me.stuck = 'write'; yield slow; me.stuck = null; } else yield walk; c.left = 0; finish(c);
  }
  function* v0(me) { for (;;) { if (!w.front.length) me.at = null; yield* call(me, 'accept', () => w.front.length > 0); const c = w.front.shift(); c.state = 'in'; me.at = c.door; yield* stay(me, c); } }
  function* v1(me) { for (;;) { yield* call(me, 'accept', () => w.front.length > 0); const c = w.front.shift(); c.state = 'in'; start({ key: 'w' + c.id, at: c.door, conn: c.id }, (one) => stay(one, c)); } }

  /* ---------- v2: a short list ---------- */
  const ring = (r) => { if (!w.list.some((x) => x.id === r.id && x.write === r.write)) { w.list.push(r); news('ring', r.id); } };
  function* sendRest(me, c) {
    while (c.left > 0) { count(me, 'write'); yield walk; if (!c.room) { c.wants = !how.norest; return; } c.left--; busy(c); }
    finish(c);
  }
  function* v2(me) {
    for (;;) {
      me.at = null; yield* call(me, 'wait', () => w.list.length > 0); w.batch = w.list.splice(0);
      while (w.batch.length) {
        const r = w.batch[0];
        if (r.front) {
          while (w.front.length) { count(me, 'accept'); yield walk; const c = w.front.shift(); c.state = 'in'; c.watched = true; if (c.inbox > 0) ring({ id: c.id, door: c.door, c }); }
          count(me, 'accept'); yield walk;
        } else if (r.c.state !== 'done') {
          const c = r.c; me.at = c.door; yield walk * .8;
          if (!r.write) {
            if (how.once) { count(me, 'read'); yield walk; take(c); } else for (;;) { count(me, 'read'); yield walk; if (!c.inbox) break; take(c); }
          }
          if (c.got >= c.need) yield* sendRest(me, c);
        }
        w.batch.shift();
      }
    }
  }

  /* ---------- v3: two trays ---------- */
  const order = (kind, c) => w.orders.push({ id: ++w.ids, kind, c, door: c?.door });
  /* the kernel does what it can of the orders that were handed in */
  function kernel() {
    let moved = false;
    for (const o of [...w.pending]) {
      if (o.kind === 'accept') { if (!w.front.length) continue; o.c = w.front.shift(); o.c.state = 'in'; o.door = o.c.door; }
      else if (o.kind === 'read') { if (!o.c.inbox) continue; take(o.c); }
      else { if (!o.c.room) continue; o.c.left--; busy(o.c); }
      w.pending.splice(w.pending.indexOf(o), 1); w.done.push(o); moved = true;
    }
    return moved;
  }
  function* v3(me) {
    order('accept');
    for (;;) {
      count(me, 'wait'); w.pending.push(...w.orders.splice(0)); kernel();
      if (!w.done.length) { me.stuck = 'enter'; yield () => w.done.length > 0; me.stuck = null; w.woken++; }
      yield walk;
      while (w.done.length) {
        const { kind, c } = w.done[0];
        if (kind === 'accept') { order('accept'); order('read', c); }
        else if (kind === 'read') order(c.got >= c.need ? 'write' : 'read', c);
        else if (c.left > 0) order('write', c);
        else finish(c);
        w.done.shift(); yield walk * .5;
      }
    }
  }

  /* ---------- time ---------- */
  function start(me, gen) { const one = { at: null, stuck: null, until: null, ...me }; one.gen = gen(one); w.workers.push(one); return one; }
  function step(me) {
    if (me.until && !me.until()) return false; const { value, done } = me.gen.next();
    if (done) w.workers.splice(w.workers.indexOf(me), 1); else me.until = typeof value === 'number' ? after(value) : value;
    return true;
  }
  function settle() {
    for (const c of w.conns) if (!c.room && w.t >= c.freeAt - EPS) { c.room = true; if (c.wants) { c.wants = false; ring({ id: c.id, door: c.door, write: true, c }); } }
    for (let moved = true, n = 0; moved && n < 400; n++) { moved = version > 2 && kernel(); for (const me of [...w.workers]) if (step(me)) moved = true; }
  }
  start({ key: 'boss' }, [v0, v1, v2, v3][version]);

  Object.assign(w, {
    /* a client connects. It stands at the front door until it is let in */
    knock(door, name = '') {
      const c = { id: ++w.ids, door, name, need: SHORT, sent: 0, inbox: 0, got: 0, left: 1, big: false, room: true, wants: false, state: 'front', born: w.t, whole: null, doneAt: null };
      w.conns.push(c); w.front.push(c); if (version === 2) ring({ id: 'front', front: true }); return c;
    },
    send(c, n) { if (n <= 0) return; c.inbox += n; c.sent += n; if (c.sent >= c.need && c.whole === null) c.whole = w.t; news('bytes', c.id); if (version === 2 && c.watched && c.state === 'in') ring({ id: c.id, door: c.door, c }); },
    ask: (c) => w.send(c, c.need - c.sent),
    half: (c) => w.send(c, Math.floor(c.need / 2)),
    long(c) { c.need = LONG; w.ask(c); },
    big(c) { c.big = true; c.left = PIECES; w.ask(c); },
    tick: (dt) => { for (let left = dt; left > EPS;) { const s = Math.min(.05, left); w.t += s; left -= s; settle(); } },
    /* run until something is true, at most `long` seconds. The stories wait like this */
    until: (yes, long = 60) => { for (let i = 0; i < long * 20 && !yes(); i++) w.tick(.05); return yes(); },
    take: () => w.events.splice(0),
    /* forget clients that were answered a while ago, so that their door is free again */
    sweep(keep) { w.conns = w.conns.filter((c) => c.state !== 'done' || w.t - c.doneAt < keep); },
    at: (door) => w.conns.findLast((c) => c.door === door),
    /* whole requests with no whole answer */
    waiting: (older = 0) => w.conns.filter((c) => c.whole !== null && c.state !== 'done' && w.t - c.whole >= older),
    /* the workers that wait at doors, or the one that does everything */
    threads: () => (version === 1 ? w.workers.length - 1 + (w.crowd ? CROWD : 0) : 1),
  });
  settle();
  return w;
}
