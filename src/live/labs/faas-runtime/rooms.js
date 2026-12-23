/* The function runtime in small, with the same rules as the Go code in labs/faas-runtime/pkg/faas (runtime.go, v0.go to v3.go).
   Time is counted in milliseconds and moves only in until(). No pictures here. What the letters of a call mean:
     from    where its room came from: 'init' (a new one, the start-up code runs), 'photo' (a new one from the photo), 'free'
     ticket  { seed, n }: the n-th number out of the dice `seed`. Two tickets with the same pair have the same number
     how     the two mistakes of the missions: staysOnList, keepsBroken. What they do was tried with real processes: when several
             people are in one room, the first one gets an answer, the others an error, and the room is broken
   labs/faas-runtime/pkg/faas/page_test.go checks that the Go code does the same. */
export const PHOTO = 100, CALL = 50, LIMIT = 2000;

export function createRuntime({ version, init = 800, keep = 60000, how = {}, random = Math.random, note = () => {} }) {
  const rooms = [], free = [], calls = [], later = [], numbers = new Map(), used = new Set(), given = new Map(); let time = 0, order = 0, seeds = 0, ids = 0, photo = null;
  const at = (t, what) => { const e = { t, n: order++, what }; let i = later.length; while (i && (later[i - 1].t > t)) i--; later.splice(i, 0, e); }, dice = () => ({ seed: ++seeds, n: 0 });
  /* the number that a pair stands for: three digits, and each pair has its own */
  function number({ seed, n }) { const k = `${seed}:${n}`; if (!numbers.has(k)) { let x; do x = 100 + Math.floor(random() * 900); while (used.has(x)); used.add(x); numbers.set(k, x); if (numbers.size > 700) { const [old, y] = numbers.entries().next().value; numbers.delete(old); used.delete(y); } } return numbers.get(k); }
  const next = (d) => number({ seed: d.seed, n: d.n + 1 }), take = () => { let i = 0; while (rooms.some((q) => q.place === i)) i++; return i; };

  /* a new room, and the caller waits for it */
  function open(c) {
    const slow = version < 2, room = { id: ++ids, place: take(), state: 'opening', born: time, ready: time + (slow ? init : PHOTO), photo: !slow, dice: slow ? dice() : { ...photo }, call: c, others: [], used: 0 }; rooms.push(room); c.from = slow ? 'init' : 'photo';
    at(room.ready, () => { if (!slow && version === 3 && !how.sameDice) room.dice = dice(); work(room, c); }); return room;
  }
  /* takeFree in v1.go: the room that was used last, and off the list */
  function takeFree() { const last = free.length - 1; if (last < 0) return null; const { room } = free[last]; if (!how.staysOnList) free.pop(); return room; }
  function work(room, c) {
    c.start = time; if (room.dead) { done(room, c, 'crash'); return; } if (room.call && room.call !== c) { room.others.push(c); return; } room.state = 'busy'; room.call = c;
    if (c.kind === 'hang') at(time + LIMIT, () => done(room, c, 'timeout')); else at(time + CALL, () => done(room, c, c.kind === 'crash' ? 'crash' : null));
  }
  function done(room, c, error) {
    c.end = time; c.ms = Math.round(time - c.at); c.error = error; room.call = null; room.used++; if (!error) { room.dice.n++; c.ticket = { ...room.dice }; c.number = number(c.ticket); const k = `${c.ticket.seed}:${c.ticket.n}`; c.again = given.has(k); given.set(k, (given.get(k) || 0) + 1); }
    settle(room, c, error); note('end', c, free.length);
  }
  /* what happens to the room after a call */
  function settle(room, c, error) {
    if (room.others.length) { const more = room.others; room.others = []; room.dead = true; giveBack(room); for (const o of more) done(room, o, 'crash'); return; } if (room.dead) { room.state = 'free'; if (how.keepsBroken) giveBack(room); return; }
    if (error && how.keepsBroken) { room.dead = true; giveBack(room); } else if (error || version === 0) close(room, error); else giveBack(room);
  }
  function giveBack(room) { room.state = 'free'; free.push({ room, since: time }); at(time + keep, closeOld); }
  function closeOld() { let n = 0; while (free.length && time - free[0].since >= keep) { close(free.shift().room); n++; } if (n) note('idle', n, free.length); }
  function close(room, error = null) { room.dead = true; room.state = 'closed'; room.broke = !!error; room.end = time; const i = rooms.indexOf(room); if (i >= 0) rooms.splice(i, 1); }
  function until(t) { while (later.length && later[0].t <= t) { const e = later.shift(); time = Math.max(time, e.t); e.what(); } time = Math.max(time, t); }
  if (version > 1) photo = dice();

  return {
    rooms, free, calls, until, next, number, get now() { return time; }, get version() { return version; }, get photo() { return photo; }, get upcoming() { return later[0]?.t ?? Infinity; },
    set init(ms) { init = ms; }, get init() { return init; }, set keep(ms) { keep = ms; }, get keep() { return keep; }, sweep: closeOld,
    /* somebody calls now. asks: the number, kind: 'ok', 'crash' or 'hang' */
    call({ asks = 7, kind = 'ok', ...more } = {}) { const c = { id: ++ids, asks, kind, at: time, start: null, end: null, ms: null, error: null, ticket: null, again: false, ...more }; calls.push(c); if (calls.length > 400) calls.splice(0, 100); const room = version ? takeFree() : null; c.from = room ? 'free' : version < 2 ? 'init' : 'photo'; note('call', c, free.length); if (room) { c.room = room; work(room, c); } else c.room = open(c); return c; },
    /* another version from now on: what runs goes on by the new rules */
    to(v) { version = v; if (v > 1 && !photo) photo = dice(); if (v === 0) while (free.length) close(free.shift().room); },
  };
}
/* what a million calls cost with 128 MB, at the price of AWS Lambda that the Go code uses (bill.go) */
export const million = (ms) => 1e6 * (128 / 1024 * Math.ceil(ms) / 1000 * 0.0000166667 + 0.0000002);
/* was somebody let down, and how: an error, no table yet, or a number that somebody else has already */
export const letDown = (c) => (c.error ? 'error' : c.from === 'init' ? 'wait' : c.again ? 'same' : null);
