/* The three tubes under traffic, for "Break it" and the missions. Visitors keep asking, and what becomes of them comes out
   of the system in balance.js. A second of the machine takes SLOW seconds here. */
import { STEP, TIMEOUT, WORK, createSim } from './balance.js';
import { nameOf, photo, scene } from './picture.js';

export const SLOW = 2.5;
const NAMES = ['A', 'B', 'C'], RUSH = 30, REMEMBER = 14, SHOWN = 200;
const some = (n, one, many = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
/* how long a harm lasts (ms of the machine), when it is judged, and from when the visitors are counted */
const HARMS = { slow: { from: 1000, judge: 4000 }, die: { from: 0, judge: 3000 }, storm: { ends: 2000, from: 7000, judge: 8000 }, errors: { ends: 8000, from: 9000, judge: 10000 } };
const BUDGET = 4000; // with the lid off, the second tries are counted after this long

/* how: what a mission changed in the code (see balance.js). same: the machine before the version switch was moved */
export function createLive({ version = 0, rate = 70, fails = 5, coins = 10, how = {}, same = null, random = Math.random } = {}) {
  const make = () => createSim({ version, maxFails: fails, maxCoins: coins, how });
  const live = { version, rate, fails, coins, result: null };
  let sim = make(), carry = 0, seen = 0, shown = 0, gone = [], broke = [], marks = [[0, 0, 0, 0]], events = [], harm = null, quiz = null, hold = false, wants = false, asked = null, sick = false, jolt = 0, sound = 0;

  const count = (ago) => { const then = marks.findLast(([t]) => t <= sim.now - ago) || marks[0]; return { good: sim.good - then[1], failed: sim.failed - then[2], second: sim.second - then[3] }; };
  const lastSecond = () => { const c = count(1000); return [c.good, c.good + c.failed]; };

  /* ---------- what has happened ---------- */
  function news() {
    for (const n of sim.take()) {
      if (n.what === 'good' || n.what === 'bad') {
        gone.push({ k: nameOf(n.r), s: n.server, bad: n.what === 'bad', t: sim.now });
        if (seen > sound + .45) { sound = seen; events.push(n.what === 'good' ? ['soft', .3 + n.server * .2] : ['no']); }
      } else if (n.what === 'nobody') { if (!n.r.second) gone.push({ k: nameOf(n.r), s: -1, bad: true, t: sim.now }); }
      else if (n.what === 'blown') { jolt = .4; events.push(['off']); } else if (n.what === 'mended') events.push(['hit']);
    }
    marks.push([sim.now, sim.good, sim.failed, sim.second]); if (marks.length > 2600) marks = marks.slice(-2200);
    const old = gone.filter((g) => sim.now - g.t > SHOWN); if (old.length) { gone = gone.filter((g) => sim.now - g.t <= SHOWN); broke.push(...old.filter((g) => g.bad).flatMap((g) => [g.k, g.k + 'x'])); }
  }

  /* ---------- breaking it ---------- */
  const dead = () => sim.servers.filter((s) => s.dead), repair = () => { for (const s of sim.servers) { sim.revive(s.i); s.work = WORK; s.errors = 0; } };
  function start(id, who = 1) {
    if (harm) return; live.result = null; asked = null; shown = 0;
    harm = { id, who, at: sim.now, asked: sim.asked, second: sim.second, mark: null };
    if (id === 'die') sim.crash(who); if (id === 'slow') sim.servers[1].work = 500; if (id === 'storm') for (const s of sim.servers) s.work = TIMEOUT; if (id === 'errors') for (const s of sim.servers) s.errors = .5;
    events.push(['off']); if (wants) stop();
  }
  for (const id in HARMS) live[id] = () => start(id);

  /* guess first: the machine stands still until somebody has guessed */
  function stop() {
    const share = [['None', 'About a third', 'Most of them'], (r) => (r.broken < 8 ? 0 : r.broken < 55 ? 1 : 2)], back = [['Answers for everybody', 'Errors, and it stays so'], (r) => (r.broken < 50 ? 0 : 1)];
    const q = { die: [`Server ${NAMES[harm.who]} has died. **Of 100 visitors, how many get no answer?**`, ...share], slow: ['Server B now needs half a second for each request. **Of 100 visitors, how many get no answer?**', ...share],
      storm: ['All three need a second for each request, for two seconds. **And when that is over?**', ...back], errors: [`Every second answer is an error, and ${RUSH} more visitors a second come. **What when the errors stop?**`, ...back] }[harm.id];
    quiz = { text: q[0], words: q[1], right: q[2], pick: null }; hold = true;
  }

  function judge() {
    const h = harm, plan = HARMS[h.id], age = sim.now - h.at, budget = how.lid === false && h.id === 'errors';
    if (plan.ends && age >= plan.ends && !h.ended) { h.ended = true; for (const s of sim.servers) { s.work = WORK; s.errors = 0; } h.during = count(plan.ends); }
    if (h.mark === null && age >= plan.from) h.mark = sim.now;
    if (age < (budget ? BUDGET : plan.judge)) return;
    const c = count(budget ? BUDGET : sim.now - h.mark), all = c.good + c.failed, extra = Math.floor(sim.second - h.second - (sim.maxCoins + .2 * (sim.asked - h.asked)));
    const r = { harm: h.id, version, who: NAMES[h.who], broken: budget ? Math.max(0, extra) : Math.round(100 * c.failed / Math.max(1, all)), during: h.during && Math.round(100 * h.during.failed / Math.max(1, h.during.good + h.during.failed)), budget, second: sim.second - h.second, asked: sim.asked - h.asked, inside: sim.servers.reduce((n, s) => n + sim.inside(s.i).length, 0) };
    live.result = r; harm = null; shown = 0; sick = r.broken > 0; events.push(['result', r]);
    if (quiz && quiz.pick !== null) { const ok = quiz.right(r) === quiz.pick; asked = ok ? 'Right.' : 'Not this time.'; events.push([ok ? 'yes' : 'no']); } quiz = null;
  }

  /* everything as it was: new servers, empty tubes */
  live.heal = () => { sim = make(); marks = [[0, 0, 0, 0]]; gone = []; harm = quiz = live.result = asked = null; sick = hold = false; events.push(['step', .7]); };

  /* ---------- the clock: dt is seconds of the visitor ---------- */
  live.tick = (dt) => {
    seen += dt; shown += dt; broke = []; jolt = 0;
    if (live.result && shown > REMEMBER) { if (sick || dead().length || sim.servers.some((s) => s.work > WORK || s.errors)) live.heal(); live.result = null; asked = null; }
    for (carry += dt * 1000 / SLOW; carry >= STEP && !hold; carry -= STEP) {
      const busier = harm?.id === 'errors' && !harm.ended ? RUSH : 0;
      sim.step(random() < (live.rate + busier) * STEP / 1000); news(); if (harm) judge();
    }
    if (hold) carry = 0;
  };
  live.events = () => { const l = events; events = []; return l; };
  live.changed = (id) => { if (id === 'fails') sim.maxFails = fails = live.fails; if (id === 'coins') { sim.maxCoins = coins = live.coins; if (how.lid !== false) sim.coins = Math.min(sim.coins, live.coins); } };
  Object.defineProperty(live, 'busy', { get: () => !!(harm || hold) });
  Object.defineProperty(live, 'sim', { get: () => sim });

  /* a tube is pressed: that server dies, pressed again it is back */
  live.can = (what) => { const m = /^node:([012])$/.exec(what); return !!m && (sim.servers[+m[1]].dead ? !hold : !live.busy); };
  live.press = (what) => {
    if (!live.can(what)) return; const i = +what.slice(5);
    if (sim.servers[i].dead) { sim.revive(i); live.result = asked = null; events.push(['step', .6]); } else start('die', i);
  };

  /* [what stands there, is it bad], in the order of lab.meters */
  live.meters = () => { const [good, all] = lastSecond(), inside = sim.servers.reduce((n, s) => n + sim.inside(s.i).length, 0), two = count(1000).second; return [[all ? `${good} of ${all}` : 'nobody', sim.now >= 1000 && (!all || good < all * .9)], [inside.toLocaleString('en-US'), inside > 40], [`${two} a second`, two > 25]]; };

  /* a new version: the servers are as they were, and the tubes start empty */
  if (same) same.sim.servers.forEach((s) => { Object.assign(sim.servers[s.i], { dead: s.dead }); });

  /* ---------- the picture ---------- */
  live.view = (room) => scene(photo(sim, { gone: place(gone), line: sim.now >= 1000 ? lastSecond() : null, flow: Math.min(1, (live.rate + (harm?.id === 'errors' && !harm.ended ? RUSH : 0)) / 100), quick: true, crash: broke, jolt, press: true, lid: how.lid }))(room);
  const place = (list) => { const out = []; for (const s of [-1, 0, 1, 2]) for (const bad of [false, true]) list.filter((g) => g.s === s && g.bad === bad).slice(bad ? -4 : -3).forEach((g, j) => out.push({ ...g, j })); return out; };

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    const is = (text, ...acts) => ({ text, acts });
    wants = guessing && !task;
    if (hold) return quiz ? { text: quiz.text, ask: true, acts: quiz.words.map((words, i) => [words, () => { quiz.pick = i; hold = false; }]) } : is('Ready?', ['Go on', () => { hold = false; }]);
    const cure = ['Start again', live.heal];
    if (live.result) { const v = verdict(live.result); return { text: (asked ? `**${asked}** ` : '') + v.text, bad: v.bad, acts: [...(sick || dead().length || sim.servers.some((s) => s.work > WORK) ? [cure] : []), ...(v.go && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [])] }; }
    if (harm) {
      const n = NAMES[harm.who], h = harm;
      if (h.id === 'die') return is(`Server ${n} is dead. It refuses every connection. **Watch where the pointer goes.**`);
      if (h.id === 'slow') return is('Server B needs half a second now, and not a tenth. **Watch its tube.**');
      if (h.id === 'storm') return is(h.ended ? 'The servers are fast again. **Do the tubes drain?**' : 'All three servers need a whole second for each request. After a second, a visitor gives up.');
      return is(h.ended ? 'The errors are over, and the servers are fine. **Do the tubes drain?**' : `Every second answer is an error, and ${live.rate + RUSH} visitors come each second. **Watch the tubes.**`);
    }
    if (dead().length) return is(`**Server ${dead().map((s) => NAMES[s.i]).join(' and ')} is dead.** Press its tube to bring it back.`);
    if (sim.servers.some((s) => s.work > WORK)) return is('Server B is still slow.', cure);
    const [good, all] = lastSecond(); if (all > 4 && good < all * .6) return { ...is('**Most visitors get no answer.**', cure), bad: true };
    return is(version === 0 ? 'The servers take turns. Press a tube to kill that server.' : version === 1 ? 'The pointer picks the lowest pile. Press a tube to kill that server.' : version === 2 ? 'The lowest pile, and a second try after a failure. Press a tube to kill that server.' : 'A fuse beside each tube, and a jar for second tries. Press a tube to kill that server.');
  };
  return live;
}

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => (r.budget ? [`+${r.broken}`, r.broken > 0, `${some(r.broken, 'second try', 'second tries')} too many`] : [`${r.broken}%`, r.broken > 0, `${r.broken} of 100 visitors got nothing`]);

/* what came of it, in words: { text, bad, go } */
export function verdict({ harm, broken: n, who, version: v, during, budget, second, asked, inside }) {
  const bad = n > 0;
  if (budget) return n ? { bad, text: `**${some(second, 'second try', 'second tries')} for ${some(asked, 'visitor')}.** The budget allows one for every five visitors, plus a full jar. A quiet night has filled this jar without end.` } : { text: `**${some(second, 'second try', 'second tries')} for ${some(asked, 'visitor')}.** That is inside the budget of one in five.` };
  if (harm === 'slow') return n ? { bad, go: 1, text: `**${n} of 100 visitors get nothing.** B still gets every third request, and cannot work them off.` } : { text: '**Everybody gets an answer.** B keeps its requests longer, so the pointer sends it fewer. Nobody had to say that it is slow.' };
  if (harm === 'die') {
    if (!n) return v === 2 ? { go: 3, text: `**Everybody gets an answer.** ${who} still gets many requests, and each one is tried a second time somewhere else.` } : { text: `**Everybody gets an answer.** The fuse of ${who} is blown. Only a test goes there every few seconds.` };
    return { bad, go: v === 1 ? 2 : 1, text: v === 0 ? `**${n} of 100 get nothing.** The pointer goes on taking turns, and ${who} gets its share.` : v === 1 ? `**${n} of 100 get nothing.** ${who} has nothing open, so it looks like the server with the most time.` : `**${n} of 100 get nothing.** The second try goes back to ${who}, which still has the lowest pile.` };
  }
  const still = harm === 'errors' ? `While the errors lasted, ${during} of 100 got nothing.` : `While it lasted, ${during} of 100 got nothing.`;
  if (n) return { bad, go: v === 2 ? 3 : undefined, text: `**It does not end.** ${n} of 100 still get nothing, and the tubes hold ${some(inside, 'request')}. ${v === 2 ? 'Every one comes twice.' : ''}` };
  return { go: v < 2 && harm === 'errors' ? 2 : undefined, text: `**It is over.** ${still} ${v === 3 ? (harm === 'storm' ? 'The blown fuses gave the servers time to work it off.' : 'The empty jar held the second tries down.') : 'No request came twice, so the tubes could drain.'}` };
}
