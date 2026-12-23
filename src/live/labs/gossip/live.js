/* Eight servers under traffic, for "Break it" and the missions. The protocol is swim.js, which plays the code of the lab,
   so every message, every lamp and every wrong entry is counted and not thought up. A message takes 70 ms in the
   simulation. The clock runs at three quarters of real speed, and a flying message is drawn a little longer than it
   travels, so the lists on the screen are a quarter of a second behind the simulation. All of these are settings. */
import { ALIVE, DEAD, OBJECT, SUSPECT, createSim } from './swim.js';

const SIZE = 8, TRAVEL = 70, SPEED = .75, FLY = .36, LAG = .25;           // servers, ms of a message, clock, seconds of a flight and of the delay
const SPLIT = 8000, LOSS = 12000, LIMIT = [5000, 10_000, 10_000, 10_000], HEAL = 6000, SUSPECTED = 8500; // ms of the simulation: how long an accident lasts, and when we stop watching
const CALM = 16, BACK = .7, ASK = .7;                                     // seconds of the visitor
const KIND = { list: 'list', ping: 'ask', ack: 'yes', ask: 'help', 'list?': 'want' };
const short = (addr) => addr.slice(0, 8), some = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/* how: what a mission changed in the code. same: the machine before the version switch was moved */
export function createLive({ version = 0, secs = 4, pct = 20, how = {}, same = null, random = Math.random } = {}) {
  const live = { version, secs, pct, result: null, again: null }, seed = same?.seed ?? 1 + Math.floor(random() * 1e6);
  let sim = null, flights = [], history = [], events = [], clock = 0, ids = 0, now = 0, idle = 0, harm = null, wanted = null, later = same?.again || null, asking = false, guess = null, shownWrong = 0;
  const off = new Set(), ice = new Set(), name = (i) => short(sim.order[i]), index = (a) => sim.order.indexOf(a);
  let bytes = [], lastBytes = 0, rest = 0;

  /* ---------- a cluster that knows itself ---------- */
  function base(keep = []) {
    sim = createSim({ version, size: SIZE, seed, travel: TRAVEL, how, watch });
    sim.until(20_000, sim.right); sim.run(1000);
    off.clear(); ice.clear(); for (const i of keep) { sim.crash(sim.order[i]); off.add(i); }
    flights = []; history = []; harm = null; asking = false; guess = null; bytes = []; lastBytes = sim.bytes; snapshot();
  }
  function watch(what, f) {
    if (what === 'nobody') { const x = flights.find((q) => q.id === f.id); if (x) x.lost = true; return; }
    if (what !== 'send' || !sim) return;
    const about = harm?.target ?? -1, news = (f.m.news || []).map(([a, l]) => [index(a), l[0], l[1]]);
    flights.push({ id: f.id, k: 'm' + f.id, at: clock + Math.max(0, f.left - now) / SPEED / 1000, from: index(f.from), to: index(f.to), kind: KIND[f.m.kind], about: index(f.m.target), news: f.m.kind === 'list' ? news : news.filter((q) => q[0] === about || q[1] !== ALIVE).slice(0, 2), lost: f.lost || off.has(index(f.to)) || ice.has(index(f.to)) });
  }

  /* ---------- what is on the lists now ---------- */
  function lists() {
    return sim.order.map((a, i) => sim.order.map((b, j) => {
      const l = sim.says(a, b), s = l ? l[0] : -1, since = sim.nodes.get(a).node.since?.get(b);
      return { s, n: l ? l[1] : 0, left: s === SUSPECT && since !== undefined ? Math.max(0, 1 - (sim.now - since) / OBJECT) : undefined, lie: i !== j && s >= 0 && s !== (off.has(j) ? DEAD : ALIVE) };
    }));
  }
  const waits = () => sim.order.map((a, i) => (version === 3 && !off.has(i) && harm?.target >= 0 ? sim.nodes.get(a).node.rumors().filter((r) => index(r.addr) === harm.target).map((r) => [index(r.addr), r.line[0], r.line[1], 1 - r.told / 12]) : undefined));
  function snapshot() { history.push({ clock, lists: lists(), off: new Set(off), ice: new Set(ice), waits: waits(), cut: !!sim.reach, wrong: sim.wrong() }); while (history.length > 2 && history[1].clock <= clock - LAG) history.shift(); }
  const shown = () => history.findLast((h) => h.clock <= clock - LAG) || history[0];

  /* ---------- breaking it ---------- */
  const running = () => sim.order.map((_, i) => i).filter((i) => !off.has(i) && !ice.has(i));
  const dirty = () => off.size || ice.size || sim.reach || sim.loss || sim.wrong();
  function strike(what, who) {
    const pool = running(), target = who ?? pool[1 + Math.floor(random() * (pool.length - 1))];
    harm = { id: what, target: what === 'split' || what === 'loss' ? -1 : target, began: sim.now, over: sim.now, changed: sim.now, last: '', right: 0, buried: false, false: new Set(), seen: false, secs: live.secs, pct: live.pct, t: 0, asked: false };
    live.result = null; guess = null; flights = flights.filter((f) => f.at > clock - FLY);
    if (what === 'kill') { sim.crash(sim.order[target]); off.add(target); events.push(['off']); }
    if (what === 'freeze') { sim.pause(sim.order[target]); ice.add(target); harm.over = sim.now + harm.secs * 1000; events.push(['off']); }
    if (what === 'split') { const left = (a) => index(a) < SIZE / 2; sim.reach = (a, b) => left(a) === left(b); harm.over = sim.now + SPLIT; events.push(['off']); }
    if (what === 'loss') { sim.loss = harm.pct / 100; harm.over = sim.now + LOSS; events.push(['step', .5]); }
  }
  /* every accident begins with lists that are right. If they are not, everything goes back first */
  const wish = (what) => () => { if (live.busy) return; if (dirty()) { base(); wanted = what; idle = 0; return; } strike(what); };
  live.kill = wish('kill'); live.freeze = wish('freeze'); live.split = wish('split'); live.loss = wish('loss');

  /* a press on a server cuts its power. A press on a dark one starts it again, with an empty memory */
  live.can = (what) => { const i = +what.slice(5); return !live.busy && what.startsWith('node:') && (off.has(i) || running().length > 2); };
  live.press = (what) => {
    if (!live.can(what)) return; const i = +what.slice(5);
    if (off.has(i)) { off.delete(i); sim.restart(sim.order[i]); live.result = null; events.push(['step', .4]); return; }
    if (dirty()) base(); strike('kill', i);
  };
  live.changed = () => {};

  /* ---------- watching until it has settled ---------- */
  function judge() {
    const h = harm, t = sim.now; if (t < h.over) return;
    if (h.id === 'freeze' && ice.size) { ice.clear(); sim.resume(sim.order[h.target]); events.push(['step', .5]); h.changed = t; }
    if (h.id === 'split' && sim.reach) { sim.reach = null; events.push(['step', .5]); h.changed = t; }
    if (h.id === 'loss' && sim.loss) { sim.loss = 0; h.changed = t; }
    const wrong = sim.wrong(), clocks = running().some((i) => sim.nodes.get(sim.order[i]).node.since?.size), key = lists().map((l) => l.map((c) => c.s).join('')).join();
    if (key !== h.last) { h.last = key; h.changed = t; }
    if (!h.seen && (h.target < 0 || running().some((i) => i !== h.target && (sim.says(sim.order[i], sim.order[h.target])?.[0] ?? ALIVE) !== ALIVE))) h.seen = t;
    h.right = wrong || clocks ? t : h.right || t;
    const quiet = wrong === 0 && !clocks && t - h.right >= 1000 && t - h.over >= 1500;
    const stuck = version < 2 && !clocks && wrong > 0 && t - h.changed >= 3000 && t - h.over >= 3000 && (h.seen || version === 0);
    const end = h.id === 'freeze' ? h.over + HEAL : Math.max(h.over + LIMIT[version], h.id === 'kill' && h.seen ? h.seen + SUSPECTED : 0);
    if (!quiet && !stuck && t < end) return;
    finish(Math.max(sim.wrong(), h.false.size), t - h.over);
  }
  /* who is buried. A server that has objected already and is buried all the same counts, even if it comes back again */
  function note(before, after) {
    const h = harm; for (const i of running()) for (const j of sim.order.keys()) {
      if (i === j || off.has(j) || after[i][j].s !== DEAD) continue; h.buried = true;
      if (before[i][j].s === ALIVE && before[i][j].n > 0 && sim.now > h.over) h.false.add(i + ':' + j);
    }
  }
  function finish(broken, took) {
    const h = harm, r = { harm: h.id, broken, version, target: h.target >= 0 ? name(h.target) : '', took, buried: h.buried, again: h.false.size > 0, secs: h.secs, pct: h.pct, guess }; harm = null; live.result = r; idle = 0; events.push(['result', r]); events.push([broken ? 'no' : 'yes']);
  }

  /* ---------- the clock: dt is seconds of the visitor ---------- */
  live.tick = (dt) => {
    idle += dt; if (asking) return;
    clock += dt; if (harm) harm.t += dt;
    if (wanted && idle > BACK) { const w = wanted; wanted = null; strike(w); }
    if (later && !harm && idle > 1.1) { const w = later; later = null; strike(w); }
    const lines = harm ? lists() : null;
    now = sim.now; for (rest += dt * SPEED * 1000; rest >= 10; rest -= 10) sim.step();
    if (harm) { const after = lists(); if (harm.target >= 0 && lines.some((l, i) => l[harm.target].s !== after[i][harm.target].s)) events.push([after.some((l) => l[harm.target].s === DEAD) ? 'hit' : 'soft', .25]); note(lines, after); judge(); }
    flights = flights.filter((f) => clock - f.at < FLY * 1.05); snapshot();
    bytes.push([clock, sim.bytes - lastBytes]); lastBytes = sim.bytes; while (bytes.length && bytes[0][0] < clock - 3) bytes.shift();
    if (!harm && !wanted && !later && live.result && idle > CALM) { live.result = null; if (dirty()) base([...off]); }
  };
  live.events = () => { const l = events; events = []; return l; };
  Object.defineProperties(live, { busy: { get: () => !!harm || !!wanted || !!later }, sim: { get: () => sim }, seed: { get: () => seed }, off: { get: () => off } });

  /* [what stands there, is it bad], in the order of lab.meters */
  live.meters = () => {
    const h = shown(), span = bytes.length > 1 ? clock - bytes[0][0] : 0, each = span > .5 ? bytes.reduce((a, b) => a + b[1], 0) / (span * SPEED) / (SIZE - off.size) : 0;
    return [[String(h.wrong), h.wrong > 0], [!each ? 'counting' : each < 1000 ? `${Math.round(each / 10) * 10} B` : `${(each / 1000).toFixed(1)} KB`, false]];
  };

  /* ---------- the picture ---------- */
  live.view = () => {
    const h = shown(), cards = sim.order.map((a, i) => ({
      k: a, name: short(a), state: h.off.has(i) ? 'off' : h.ice.has(i) ? 'ice' : 'on', act: .35, tag: h.ice.has(i) ? ['stands still', 'ice'] : undefined, press: !live.busy && live.can('node:' + i) ? 'node:' + i : undefined, waits: h.waits[i],
      cells: h.lists[i],
    }));
    const flies = flights.filter((f) => f.at <= clock).map((f) => ({ k: f.k, from: f.from, to: f.to, kind: f.kind, about: f.about, news: f.news, lost: f.lost, t: Math.max(.001, (clock - f.at) / FLY), hot: f.kind === 'list' ? false : undefined }));
    return { cards, flies, core: { count: 'lies', words: 'wrong entries', one: 'wrong entry', sub: h.cut ? 'the network is in two halves' : undefined }, cut: h.cut };
  };

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    const is = (text, ...acts) => ({ text, acts });
    if (wanted) return is('First everything goes back to the start.');
    if (later) return is('The same accident again, now with this version.');
    if (harm) {
      const who = harm.target >= 0 ? name(harm.target) : '', what = { kill: `**${who} loses its power.** It can't say goodbye.`, freeze: `**${who} stands still for ${some(harm.secs, 'second')}.** It is not dead. It is only busy.`, split: '**The cable in the middle is cut** for eight seconds. Each half can only talk to itself.', loss: `**One message in ${Math.round(100 / harm.pct)} gets lost,** for twelve seconds. All servers are fine.` }[harm.id];
      if (guessing && !task && !harm.asked && harm.t >= ASK) asking = true;
      if (asking) { const say = (i) => () => { asking = false; harm.asked = true; guess = i; }; return { text: `${what} **How many entries are still wrong when it is all over?**`, ask: true, acts: [['None', say(0)], ['1 to 10', say(1)], ['More than 10', say(2)]] }; }
      if (harm.id === 'kill' && sim.now - harm.began > 1500) return is(version === 0 ? `${who} is dark. **Do the others notice?**` : version === 1 ? `Somebody asks ${who}, and gets no answer. **The bad news goes around.**` : `${who} is a suspect. **A clock burns on every list:** five seconds to object.`);
      if (harm.id === 'freeze' && !ice.size) return is(`${who} is back. **Does anybody believe it?**`);
      if (harm.id === 'split' && !sim.reach) return is('The cable is whole again. **Do the halves find each other?**');
      if (harm.id === 'loss' && !sim.loss) return is('Nothing gets lost any more. **What is left on the lists?**');
      return is(what);
    }
    if (live.result) { const v = verdict(live.result, version), r = live.result; return { text: (r.guess === null ? '' : r.guess === (r.broken === 0 ? 0 : r.broken <= 10 ? 1 : 2) ? '**Right.** ' : '**Not this time.** ') + v.text, bad: v.bad, acts: v.go !== undefined && !task ? [[`The same in v${v.go}`, () => { live.again = r.harm; to(v.go); }]] : [] }; }
    if (off.size && !task) return is('A server is dark. **Press it again to start it, or break something else.**');
    if (task) return is('Eight servers, and each has its own list. **Press a server, or use a button.**');
    return is([
      'Twice a second every server sends its whole list to three others. **Press a server to cut its power.**',
      'Now every server also asks one other, once a second: are you there? **Press a server, or freeze one.**',
      'A silent server is only a suspect, for five seconds. **And a suspect may object.** But the lists never stop flying.',
      'No lists any more. Only questions and answers, and news ride along. **Watch how little is sent.**',
    ][version]);
  };
  base(same ? [...same.off] : []); return live;
}

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => [String(r.broken), r.broken > 0, r.broken ? `${some(r.broken, 'entry', 'entries')} stayed wrong` : 'Every list is right again'];

/* what an accident did, in words: { text, bad, go } */
export function verdict(r, version) {
  const n = r.broken, wrong = `**${some(n, 'entry', 'entries')} ${n === 1 ? 'is' : 'are'} wrong${version < 2 ? ', for ever' : ''}.**`, all = '**Every list is right again.**', secs = `${(r.took / 1000).toFixed(1)} s`;
  if (n) {
    if (version === 3 && !r.again) return { text: `${wrong.replace(' wrong', ' still wrong')} A piece of news missed somebody. The full list, asked for every ten seconds, will mend it.`, bad: true };
    if (version === 0) return { text: `${wrong} Nobody misses a server that says nothing. A list can only grow.`, bad: true, go: 1 };
    if (version === 1 && r.harm === 'freeze') return { text: `${wrong} ${r.target} works again, and no news can say so: alive is not worse than dead.`, bad: true, go: 2 };
    if (version === 1 && r.harm === 'split') return { text: `${wrong} Each half buried the other, and passed that on when the cable was whole again.`, bad: true, go: 2 };
    if (version === 1) return { text: `${wrong} Servers that work were called dead, and they cannot come back.`, bad: true, go: 2 };
    if (r.again) return { text: `${wrong} A server that works was buried after it had objected.`, bad: true };
    if (r.harm === 'kill') return { text: `${wrong} The dead server is still not dead on every list, long after its five seconds.`, bad: true };
    return { text: `${wrong}`, bad: true };
  }
  if (r.harm === 'kill') return { text: `${all} All of them have ${r.target} as dead, ${secs} after the accident.` };
  if (version === 0) return { text: `${all} v0 never calls anybody dead. So it can't be wrong about one that comes back.`, go: 1 };
  if (r.harm === 'freeze') return { text: r.buried ? `${all} ${r.target} was dead on the lists. Then it woke, read that, and objected with a higher number.` : `${all} ${r.target} was only a suspect, and objected in time.` };
  if (r.harm === 'split') return { text: r.buried ? `${all} Each half buried the other. Then both read their own death, and objected.` : `${all} The cable came back in time.` };
  return { text: r.buried ? `${all} Some were buried by mistake, and came back.` : `${all} Lost messages looked like silence, but every suspect objected.` };
}
