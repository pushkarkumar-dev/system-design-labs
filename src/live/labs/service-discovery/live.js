/* The four servers under traffic, for "Break it" and the missions. The rules are registry.js, which plays the lab's
   code, so every line of both lists and every failed request is counted. One second of the visitor is five seconds of
   the run, the shop sends a request every 2.5 of them, and a heartbeat or a list is on its way for a third of a second.
   All of these are settings.

   Without `how` a result counts every request that failed during the accident. With `how` (a mission, and the checker's
   run of the untouched code against it) it counts only the requests that failed when nothing was wrong any more. */
import { createSim, STEP } from './registry.js';
import { snapshot } from './story.js';

const SPEED = 5, EVERY = 2500, IDS = [1, 2, 3, 4];
const BACK_AFTER = 5000, DOWN = 40_000, QUIET = 10_000, LEAST = 6000, FOREVER = 30_000; // ms of the run
const FLY = { beat: .34, bye: .34, list: .45, ask: .16, answer: .16, req: .42, refused: .3 };              // seconds of the visitor
const ASK = .6, AGAIN = .7;
const some = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`, name = (i) => 'pay-' + i;

export function createLive({ version = 0, every = 10, lease = 30, look = 30, how, same = null, random = Math.random } = {}) {
  const mission = how !== undefined, live = { version, every, lease, look, result: null, again: null };
  let sim = null, flights = [], events = [], clock = 0, rest = 0, sent = 0, zero = 0, idle = 0, harm = null, wanted = null, later = same?.again || null, asking = false, guess = null, hold = {}, held = null;

  /* ---------- four servers that are all on the lists ---------- */
  function base(off = []) {
    sim = createSim({ version, how, auto: false, beat: live.every * 1000, ttl: live.lease * 1000, refresh: live.look * 1000 });
    if (version === 2) sim.pick();
    for (const id of off) sim.crash(id);
    sim.on = watch; sim.failed = 0; sim.good = 0; zero = sim.now; flights = []; hold = {}; held = null; harm = null; asking = false; guess = null; sent = EVERY - 700;
  }
  const fly = (kind, o = {}) => flights.push({ kind, at: clock, long: FLY[kind] ?? FLY.req, ...o });
  const lines = () => IDS.map((i) => !!sim.entry(i));
  /* what the run has just done, as something that flies. The lists change on the screen when it has arrived */
  function watch(what, data) {
    if (what === 'beat') { const e = data.before > sim.now ? { addr: sim.entry(data.id)?.addr, left: (data.before - sim.now) / sim.ttlMs, ms: data.before - sim.now } : null; hold[data.id] = { until: clock + FLY.beat, e }; fly('beat', { id: data.id }); }
    if (what === 'lost') fly('beat', { id: data, lost: true });
    if (what === 'bye') { hold[data] = { until: clock + FLY.bye, e: { addr: sim.server(data).addr, left: null, ms: 0 } }; fly('bye', { id: data }); }
    if (what === 'list' || what === 'empty') { if (what === 'list') { held = { until: clock + FLY.list, card: held && held.until > clock ? held.card : lastCard }; events.push(['ride']); } fly('list', { rows: what === 'list' ? IDS.map((i) => data.some((e) => e.id === i)) : [false, false, false, false] }); }
    if (what === 'fetch' && !data && sim.down) fly('ask', { lost: true });
    if (what === 'gone') events.push(['hit']);
  }
  let lastCard = null;

  /* ---------- the traffic ---------- */
  function send() {
    const to = sim.pick();
    if (to.none) return fly('refused', { kind: 'ask', long: FLY.refused, lost: true, to, fails: true });
    if (version < 2) { fly('ask'); fly('answer', { id: to.id, at: clock + FLY.ask }); }
    fly('req', { id: to.id, to, at: clock + (version < 2 ? FLY.ask + FLY.answer : 0) });
  }
  const reaches = (to) => !!sim.servers.find((q) => q.up && q.addr === to.addr);
  function land() {
    for (const f of flights) {
      if (f.done || clock - f.at < f.long) continue; f.done = true;
      if (!f.to) continue;
      const ok = sim.arrive(f.to); f.lost = !ok;
      if (!ok) { events.push(['no']); if (harm) { harm.failed++; harm.last = sim.now; if (sim.now > harm.over + 4000) harm.late++; } } else events.push(['soft', .12]);
    }
    flights = flights.filter((f) => clock - f.at < f.long + (f.lost ? .5 : 0));
  }

  /* ---------- breaking it ---------- */
  const up = () => sim.servers.filter((q) => q.up).map((q) => q.id);
  const right = (list) => sim.servers.every((q) => (q.up ? list(q.id)?.addr === q.addr : !list(q.id)));
  const settled = () => right((i) => sim.entry(i)) && (version < 2 || right((i) => sim.card.find((e) => e.id === i)));
  const dirty = () => sim.down || sim.servers.some((q) => !q.up || q.mute) || !settled();
  const moved = (q) => (q.addr === String(q.id) ? `${q.id}${q.id}` : String(q.id));
  function strike(what, who) {
    const pool = up(), target = what === 'down' ? 0 : who ?? pool[Math.floor(random() * pool.length)], q = target ? sim.server(target) : null;
    harm = { id: what, target, began: sim.now, over: sim.now, failed: 0, late: 0, last: 0, t: 0, asked: false, steps: [] };
    live.result = null; guess = null;
    /* a mission with v3: the connection breaks, and the change falls into the moment when it is opened again */
    const change = (at, fn) => { if (mission && version === 3) { harm.steps.push({ at, fn: () => sim.drop() }); harm.steps.push({ at, when: () => sim.reading || sim.watching, wait: 300, fn }); harm.over = sim.now + at + 1500; } else harm.steps.push({ at, fn }); };
    if (what === 'kill') { sim.crash(target); events.push(['off']); }
    if (what === 'leave') change(0, () => { sim.stop(target); events.push(['off']); });
    if (what === 'back') { sim.crash(target); events.push(['off']); change(BACK_AFTER, () => { sim.start(target, moved(q)); events.push(['step', .5]); }); harm.over += BACK_AFTER; }
    if (what === 'down') { sim.down = true; harm.over = sim.now + DOWN; events.push(['off']); harm.steps.push({ at: DOWN, fn: () => { sim.down = false; events.push(['step', .6]); } }); }
    if (what === 'lose') { events.push(['step', .5]); if (version > 0) { q.mute = true; harm.over = q.next + STEP; harm.steps.push({ at: q.next + STEP - sim.now, fn: () => { q.mute = false; } }); } else harm.over = sim.now + 10_000; }
    run();
  }
  function run() {
    for (const s of harm.steps) {
      if (s.done || sim.now < harm.began + s.at) continue;
      if (s.when) { if (!s.seen) { if (!s.when()) continue; s.seen = sim.now; } if (sim.now < s.seen + s.wait) continue; }
      s.done = true; s.fn();
    }
  }
  const wish = (what) => () => { if (live.busy) return; if (dirty()) { base(); wanted = what; idle = 0; return; } strike(what); };
  for (const id of ['kill', 'leave', 'back', 'down', 'lose']) live[id] = wish(id);

  /* a press on a server crashes it. A press on a dark one starts it again */
  live.can = (what) => { const i = +what.slice(5); if (!what.startsWith('node:')) return false; return sim.server(i).up ? !live.busy && up().length > 1 : !(harm && harm.target === i && harm.steps.some((s) => !s.done)); };
  live.press = (what) => {
    if (!live.can(what)) return; const i = +what.slice(5), q = sim.server(i);
    if (!q.up) { sim.start(i, moved(q)); live.result = null; events.push(['step', .4]); return; }
    if (dirty()) base(); strike('kill', i);
  };
  live.changed = () => { sim.beatMs = live.every * 1000; sim.ttlMs = live.lease * 1000; sim.refreshMs = live.look * 1000; };

  /* ---------- watching until it has settled ---------- */
  function judge() {
    const h = harm, t = sim.now; if (h.steps.some((s) => !s.done)) return;
    const after = t - h.over, quiet = after >= LEAST && settled() && !sim.down && t - h.last >= QUIET && !flights.some((f) => f.to && f.lost);
    const limit = version === 0 ? FOREVER : (live.lease + (version === 2 ? live.look : 0)) * 1000 + QUIET + LEAST;
    if (!(mission ? h.late >= 2 || quiet || after >= 25_000 : quiet || after >= limit)) return;
    const forever = !settled() && t - h.last < QUIET * 1.5;
    const r = { harm: h.id, broken: mission ? h.late : h.failed, failed: h.failed, forever, version, target: h.target ? name(h.target) : '', guess };
    harm = null; live.result = r; idle = 0; events.push(['result', r]); events.push([r.broken ? 'no' : 'yes']);
  }

  /* ---------- the clock: dt is seconds of the visitor ---------- */
  live.tick = (dt) => {
    idle += dt; if (asking) return;
    clock += dt; if (harm) harm.t += dt;
    if (wanted && idle > AGAIN) { const w = wanted; wanted = null; strike(w); }
    if (later && !harm && idle > 1.1) { const w = later; later = null; strike(w); }
    for (rest += dt * SPEED * 1000; rest >= STEP; rest -= STEP) { sim.step(); if (harm) run(); sent += STEP; if (sent >= EVERY) { sent -= EVERY; send(); } }
    land();
    if (harm) judge();
    else if (!wanted && !later && live.result && idle > 18) live.result = null;
  };
  live.events = () => { const l = events; events = []; return l; };
  Object.defineProperties(live, { busy: { get: () => !!harm || !!wanted || !!later }, sim: { get: () => sim }, off: { get: () => sim.servers.filter((q) => !q.up).map((q) => q.id) } });

  /* [what stands there, is it bad], in the order of lab.meters */
  live.meters = () => [[String(sim.failed), sim.failed > 0], [version === 0 ? 'for ever' : `${live.lease + (version === 2 ? live.look : version === 3 ? 1 : 0)} s`, version === 0]];

  /* ---------- the picture ---------- */
  live.view = () => {
    const v = snapshot(sim, zero);
    v.servers = v.servers.map((s) => ({ ...s, tag: s.tag ?? (sim.server(s.id).mute ? ['beat lost', 'bad'] : undefined), press: live.can('node:' + s.id) ? 'node:' + s.id : undefined }));
    v.board = v.board.map((e, i) => { const q = hold[i + 1]; if (!q || q.until <= clock) return e; return q.e ? { addr: q.e.addr, left: version === 0 ? null : q.e.left ?? e?.left ?? .03, secs: version === 0 ? null : Math.ceil(Math.max(0, q.e.ms) / 1000) || null } : null; });
    if (v.card && held && held.until > clock) v.card = held.card || v.card; else lastCard = v.card;
    v.flies = flights.filter((f) => f.at <= clock).map((f) => { if (f.kind === 'req' && !f.done) f.lost = !reaches(f.to); return { kind: f.kind, id: f.id, rows: f.rows, lost: f.lost || undefined, t: Math.max(.001, Math.min(1.6, (clock - f.at) / f.long)) }; });
    v.live = true; v.cut = version === 3 && !sim.watching && !sim.reading;
    if (harm) v.focus = harm.id === 'down' ? 'board' : 's' + harm.target;
    return v;
  };

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    const is = (text, ...acts) => ({ text, acts });
    if (wanted) return is('First everything goes back to the start.');
    if (later) return is('The same accident again, now with this version.');
    if (harm) {
      const who = harm.target ? name(harm.target) : '', again = mission && version === 3 ? ' The connection of the shop breaks first, and is opened again.' : '';
      const what = { kill: `**${who} crashes.** It can't say goodbye.`, leave: `**${who} is switched off properly** and says goodbye first.${again}`, back: `**${who} crashes, and is back 5 seconds later** at a new address.${again}`, down: '**The registry goes dark** for 40 seconds. All four servers are fine.', lose: version === 0 ? `**A heartbeat of ${who} gets lost.** In v0 there are none, so nothing happens.` : `**One heartbeat of ${who} gets lost.** The server is fine.` }[harm.id];
      if (guessing && !task && !harm.asked && harm.t >= ASK) asking = true;
      if (asking) { const say = (i) => () => { asking = false; harm.asked = true; guess = i; }; return { text: `${what} **How many requests fail?**`, ask: true, acts: [['None', say(0)], ['Some, then it stops', say(1)], ['It never stops', say(2)]] }; }
      const since = (sim.now - harm.began) / 1000;
      if (harm.id === 'kill' && since > 4) return is(version === 0 ? `${who} is dark, and the board still lists it. **Does anybody notice?**` : version === 2 && !sim.entry(harm.target) ? `The board has dropped ${who}. **The shop has not looked again yet.**` : sim.entry(harm.target) ? `No more heartbeats from ${who}. **Its ring is running out,** and requests still go there.` : `The ring of ${who} ran out, and **the line is gone.** Nobody had to report it.`);
      if (harm.id === 'down' && since > 4) return is(sim.down ? version < 2 ? '**The shop asks, and nobody answers.** No request leaves, although all four servers are fine.' : '**The requests go on.** The shop sends from its own card.' : 'The registry is back. **The heartbeats fill the board again.**');
      return is(what);
    }
    if (live.result) { const r = live.result, v = verdict(r, version), right = r.forever ? 2 : r.failed ? 1 : 0; return { text: (r.guess === null ? '' : r.guess === right ? '**Right.** ' : '**Not this time.** ') + v.text, bad: v.bad, acts: v.go !== undefined && !task ? [[`The same in v${v.go}`, () => { live.again = r.harm; to(v.go); }]] : [] }; }
    if (live.off.length && !task) return is('A server is dark. **Press it to start it again, or break something else.**');
    if (task) return is('Four servers, one registry, one shop. **Use a button.**');
    return is([
      'Every server has written itself in once. The shop asks the board before each request. **Press a server to crash it.**',
      'Each line now runs out after 30 seconds, and every heartbeat fills it again. **Press a server, or use a button.**',
      'The shop keeps its own card and looks again every 30 seconds. **Switch off a server, and watch the threads.**',
      'The registry now sends the whole list after every change. **Switch off a server, and watch the card.**',
    ][version]);
  };
  base(same?.off ?? []); return live;
}

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => [r.forever ? `${r.failed}+` : String(r.failed), r.failed > 0, r.forever ? `${r.failed} failed, and it does not stop` : r.failed ? `${some(r.failed, 'request')} failed` : 'No request failed'];

/* what an accident did, in words: { text, bad, go } */
export function verdict(r, version) {
  const n = r.failed, lost = `**${some(n, 'request')} failed.**`, none = '**Not one request failed.**', who = r.target;
  if (r.forever) return { bad: true, go: version === 0 ? 1 : undefined, text: version === 0 ? `**${some(n, 'request')} failed, and it goes on.** Nothing ever takes a line off this board.` : `**${some(n, 'request')} failed, and it goes on.** The shop still has the wrong line.` };
  if (n) {
    if (r.harm === 'down' && version === 1) return { bad: true, go: 2, text: `${lost} The servers were fine all along. The shop had no list of its own.` };
    if (r.harm === 'down') return { bad: true, go: version === 0 ? 1 : undefined, text: `${lost} The shop could not ask.` };
    if (version === 2 && r.harm !== 'kill') return { bad: true, go: 3, text: `${lost} The board knew, but the card of the shop was old.` };
    if (version === 3) return { bad: true, text: `${lost} A crash sends no news. ${who} got requests until its ring ran out.` };
    if (r.harm === 'kill') return { bad: true, go: version === 2 ? 3 : undefined, text: version === 2 ? `${lost} First the ring had to run out, and then the shop had to look again.` : `${lost} Until the ring ran out, ${who} stayed on the list.` };
    return { bad: true, text: `${lost} That was the time when ${who} was not there.` };
  }
  if (r.harm === 'down') return { text: `${none} The shop sent from its own card while the registry was gone.` };
  if (r.harm === 'lose') return { text: version === 0 ? `${none} v0 has no heartbeats.` : `${none} The next heartbeat came before the ring ran out.` };
  if (r.harm === 'leave') return { text: version === 3 ? `${none} The list reached the shop in the same moment.` : `${none} The shop asks before each request, so it knew at once.` };
  return { text: none };
}
