/* The four episodes of the page, one for each version. Every list, every message and every number in a question comes
   from one run of swim.js, which plays the lab's code. A message takes 70 ms there, and is shown about ten times slower. */
import { ALIVE, DEAD, OBJECT, SUSPECT, createSim } from './swim.js';

/* one new name among 100 servers: who told each server, and in which round. Go plays the same run in page_test.go */
export const WAVE = {
  seed: 3,
  round: '1345333333333434543343432332233143323432433233443333233322344334233433224323312244333434213333223320',
  from: [99, 79, 61, 90, 36, 57, 36, 28, 98, 19, 88, 21, 5, 95, 52, 83, 62, 32, 92, 64, 49, 98, 1, 0, 28, 92, 79, 52, 52, 24, 78, 0, 90, 56, 33, 79, 43, 8, 77, 52, 88, 65, 43, 0, 95, 35, 61, 98, 24, 88, 45, 18, 89, 18, 77, 44, 39, 89, 10, 74, 54, 31, 93, 11, 79, 57, 98, 64, 18, 75, 77, 28, 50, 56, 77, 27, 10, 0, 0, 89, 6, 8, 43, 45, 10, 63, 78, 56, 39, 0, 36, 52, 74, 95, 0, 39, 78, 31, 31, -1],
};
/* what 100 servers send while nothing happens, in KB a second from each one: v2 and v3, measured by page_test.go */
export const COST = [35, 1];

const KIND = { list: 'list', ping: 'ask', ack: 'yes', ask: 'help', 'list?': 'want' }, MS = 640, short = (addr) => addr.slice(0, 8), TRAVEL = 70;
const secs = (ms) => (ms / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' s';

/* one episode: e.sim runs, step() writes down a sentence, a line of code and the picture after it */
function episode(version, seed) {
  const e = { steps: [], log: [] }, off = new Set(), ice = new Set(); let from = 0, was = new Map();
  const sim = e.sim = createSim({ version, seed, travel: TRAVEL, watch: (what, f, news) => { if (what === 'send') e.log.push(f); else if (what === 'nobody') f.nobody = true; else { f.came = sim.now; f.news = news; } } }), at = (i) => sim.order[i], index = (a) => sim.order.indexOf(a);
  e.name = (i) => short(at(i)); e.mark = () => { from = e.log.length; };
  e.warm = (ms) => { sim.until(20000, sim.right); sim.run(ms); e.mark(); };             // everybody knows everybody, and then a moment of quiet
  e.crash = (i) => { off.add(i); sim.crash(at(i)); }; e.pause = (i) => { ice.add(i); sim.pause(at(i)); }; e.resume = (i) => { ice.delete(i); sim.resume(at(i)); }; e.restart = (i) => { off.delete(i); sim.restart(at(i)); };
  /* the messages of this step that shall be seen. They leave in the order in which they were sent, and whoever has to hear something first waits for it */
  function flights(show, o) {
    const seen = []; return e.log.slice(from).filter((f) => show(f, index(f.from), index(f.to))).map((f) => {
      const before = seen.filter((s) => s.f.to === f.from && s.f.came <= f.left).map((s) => s.wait + s.ms + 60), same = seen.filter((s) => s.f.left === f.left && s.f.from === f.from).length, wait = Math.max(0, ...before) + same * 70 + (o.apart || 0) * seen.length, news = (f.m.news || []).map(([x, l]) => [index(x), l[0], l[1]]);
      const fly = { f, k: 'm' + f.id, from: index(f.from), to: index(f.to), kind: KIND[f.m.kind], about: index(f.m.target), news: f.m.kind === 'list' ? news : news.filter((x) => x[0] === o.about), wait, ms: o.ms || MS, lost: f.nobody || (ice.has(index(f.to)) && !f.came) || undefined, stay: o.stay }; seen.push(fly); return fly;
    });
  }
  /* o: show(f, from, to): which messages fly, about: the server whose news are seen on them, focus: the server where it happens, say: { server: [words, tone] },
     core: the middle, own: ms after which a server's own decision is seen, state: { server: 'on' }, waits: show the news that wait for a ride */
  e.step = (say, code, o = {}, { ask, sound = 'step', key = false } = {}) => {
    const flies = o.show ? flights(o.show, o) : [], now = new Map(), end = Math.max(0, ...flies.map((f) => f.wait + f.ms));
    const cards = sim.order.map((a, i) => ({
      k: a, name: short(a), state: o.state?.[i] || (off.has(i) ? 'off' : ice.has(i) ? 'ice' : 'on'), act: .35, tag: (o.state?.[i] || (ice.has(i) && 'ice')) === 'ice' ? ['stands still', 'ice'] : undefined, say: o.say?.[i] && [...o.say[i], end], gold: o.focus === i, waits: o.waits && !off.has(i) ? sim.nodes.get(a).node.rumors().filter((r) => index(r.addr) === o.about).map((r) => [index(r.addr), r.line[0], r.line[1], 1 - r.told / 12]) : undefined,
      cells: sim.order.map((b, j) => {
        const l = sim.says(a, b), s = l ? l[0] : -1, n = l ? l[1] : 0, key = i + ':' + j, v = s + '/' + n, old = was.get(key), since = sim.nodes.get(a).node.since?.get(b); now.set(key, v);
        const f = old !== undefined && old !== v ? flies.filter((q) => q.to === i && q.f.news?.includes(b)).at(-1) : null;
        return { s, n, left: s === SUSPECT && since !== undefined ? Math.max(0, 1 - (sim.now - since) / OBJECT) : undefined, lie: i !== j && s >= 0 && s !== (off.has(j) ? DEAD : ALIVE), at: old === v || old === undefined ? undefined : f ? f.wait + f.ms - 40 : o.own ? end : undefined };
      }),
    }));
    was = now; e.steps.push({ say, at: code, ask, sound, key, view: { cards, flies: flies.map(({ f, ...rest }) => rest), core: o.core && (o.core.count ? o.core : { ...o.core, at: o.late ? end : 0 }), cut: o.cut } }); if (!o.keep) e.mark();
  };
  e.crowd = (say, code, cells, o = {}, { ask, sound = 'step', key = false } = {}) => { e.steps.push({ say, at: code, ask, sound, key, view: { crowd: { cells }, flies: o.flies || [], core: o.core } }); e.mark(); };
  return e;
}
const MISSING = { count: 'dark', words: 'names are missing', one: 'name is missing' }, WRONG = { count: 'lies', words: 'wrong entries', one: 'wrong entry' }, news = (f) => f.news?.length > 0, about = (addr) => (f) => !!f.news?.includes(addr);
/* a hundred servers that talk all the time. Who writes to whom is made up, how often is not */
const chatter = (each, ms, fat) => Array.from({ length: 100 * each }, (_, n) => ({ k: 'q' + n, from: n % 100, to: (n * 37 + 11 + Math.floor(n / 100) * 29) % 100, wait: (n * 61) % 1000, loop: 1000, ms, fat })).filter((f) => f.from !== f.to);

function v0() {
  const e = episode(0, 4), { sim, step } = e, T = 'v0-tick', R = 'v0-receive';
  step('Eight servers want to share their work. **But nobody has a list of who is there.**', ['v0-join', 'func (n *GossipNode) Join(', 'seed string'], { core: MISSING });
  sim.run(990); step('Each of them knows itself and the first server. **So they all write to cache.01, and send what they know.**', [T, 'n.send(peer, list)', 'n.send(peer, list)'], { show: (f, a, b) => b === 0 && news(f), apart: 90, core: MISSING, focus: 0 }, { sound: 'ride' });
  sim.run(110); step('Now cache.01 has the whole list. Twice a second it sends it **to three others, picked at random.**', [T, 'for _, peer := range n.pick(Fanout) {', 'n.pick(Fanout)'], { show: (f, a) => a === 0 && news(f), core: MISSING, focus: 0 }, { key: true });
  sim.until(3000, sim.right); step('They tell others, and those tell others. **After a second and a half every list is complete.**', [R, 'n.members[other.Addr] = other', 'n.members[other.Addr] = other'], { show: news, core: { ...MISSING, sub: 'and nobody is in charge' } }, { sound: 'yes', key: true });
  const wave = (r) => (r - 1) * 780, rounds = Math.max(...[...WAVE.round].map(Number)), late = (i) => (i % 7) * 25, cells = (upto) => WAVE.from.map((a, i) => ({ s: a < 0 || +WAVE.round[i] <= upto ? 0 : -1, at: a < 0 ? undefined : wave(+WAVE.round[i]) + late(i) + 540 })), KNOW = { count: 'lit', words: 'of 100 know the new one' };
  e.crowd('The same with 100 servers. **One of them is new,** and nobody has heard of it yet.', [T, 'for _, peer := range n.pick(Fanout) {', 'n.pick(Fanout)'], cells(0), { core: KNOW });
  e.crowd(`**${rounds} rounds, that is ${secs(rounds * 500)}.** Whoever knows it tells it on, so it gets faster and faster.`, [T, 'n.send(peer, list)', 'n.send(peer, list)'], cells(9), { core: KNOW, flies: WAVE.from.map((a, i) => ({ k: 'w' + i, from: a, to: i, wait: wave(+WAVE.round[i]) + late(i), ms: 560 })).filter((f) => f.from >= 0) }, { sound: 'yes', key: true, ask: { text: 'In every round, each server that knows the new one tells three others. **After how many rounds do all 100 know it?**', options: [['5', 5], ['33', 33], ['99', 99]], truth: rounds } });
  sim.run(1000); e.mark(); e.crash(4); step('Back to the eight. **cache.05 loses its power.** It could not even say goodbye.', [R, 'if !known {', '!known'], { core: WRONG }, { sound: 'off', key: true });
  sim.run(500); step('The others go on telling each other what stands on their lists. **And there it is still alive.**', [T, 'list := Message{Kind: "list", News: n.Members()}', 'n.Members()'], { show: (f, a, b) => b !== 4 && f.came, core: WRONG }, { sound: 'ride' });
  sim.run(59500); e.mark(); sim.run(500); step('A minute later, 120 rounds. A list can only grow, **and nobody misses a server that is silent.**', [R, 'if !known {', '!known'], { show: (f, a, b) => b !== 4 && f.came, core: { ...WRONG, sub: 'a minute later' } }, { sound: 'no' });
  return { steps: e.steps, end: { bad: true, say: `<b>A dead server stays on ${sim.count(sim.order[4], ALIVE)} lists, for ever.</b> Good news spreads by itself. The bad news never starts.`, go: 'Next: v1, are you there?' } };
}

function v1() {
  const e = episode(1, 4), { sim, step } = e, ask = (f) => f.m.kind === 'ping' && !f.m.for, [five, three] = [sim.order[4], sim.order[2]];
  e.warm(1000); sim.run(1000);
  step('Every server now asks one of the others, once a second: **are you there?**', ['v1-ask', 'c.send(target, Message{Kind: "ping", Seq: c.seq})', 'Kind: "ping"'], { show: ask, keep: true, core: WRONG, apart: 40 }, { sound: 'ride' });
  step('Whoever is there answers at once. That is all it takes to be alive.', ['v1-answer', 'c.send(m.From, Message{Kind: "ack",', 'Kind: "ack"'], { show: (f) => f.m.kind === 'ack' && !f.m.for, core: WRONG, apart: 40 }, { sound: 'yes' });
  e.crash(4); step('cache.05 loses its power again. **Seven lists are wrong, as before.**', ['v1-hear', 'old, known := n.members[m.Addr]', 'n.members[m.Addr]'], { core: WRONG }, { sound: 'off' });
  sim.run(250); step('cache.06 is the first one to ask it. **200 milliseconds, and no answer.**', ['v1-next', '} else if waited >= AnswerTime {', 'waited >= AnswerTime'], { show: (f, a, b) => ask(f) && b === 4, core: WRONG, focus: 5 }, { sound: 'no' });
  sim.run(250); step('Maybe only the cable between the two is broken. **So it asks two others to try as well.**', ['v1-next', 'c.askHelpers()', 'c.askHelpers()'], { show: (f, a, b) => (f.m.kind === 'ask' && f.m.target === five) || (b === 4 && f.m.for), core: WRONG, focus: 5 });
  sim.run(650); step('The second is over, and nobody has reached it. **cache.06 writes: dead.**', ['v1-tick', 'n.hear(Member{Addr: silent, Status: Dead})', 'Status: Dead'], { core: WRONG, focus: 5 }, { sound: 'hit', key: true });
  const took = 1150 + sim.until(5000, sim.right); step(`Now the bad news travels like the good news. **After ${secs(took)} it stands on all seven lists.**`, ['v1-hear', 'n.members[m.Addr] = m', 'n.members[m.Addr] = m'], { show: about(five), core: WRONG }, { sound: 'yes', key: true });
  sim.run(1000); e.mark(); e.pause(2); step('But now cache.03 has too much to do. **It stands still, for four seconds.**', ['v1-next', 'waited := now.Sub(c.asked)', 'now.Sub(c.asked)'], { core: WRONG }, { sound: 'off' });
  sim.run(2100); step('cache.02 asks it, and two others ask it. **No answer in one second means dead,** and all six hear of it.', ['v1-tick', 'n.hear(Member{Addr: silent, Status: Dead})', 'Status: Dead'], { show: (f, a, b) => about(three)(f) || (f.left < sim.now - 1000 && ((f.m.kind === 'ping' && b === 2) || (f.m.kind === 'ask' && f.m.target === three))), core: WRONG, own: true }, { sound: 'no' });
  sim.run(1900); e.mark(); e.resume(2); sim.run(600); step('Then it goes on, as if nothing had happened. **It answers, and sends its list like before.**', ['v1-answer', 'c.send(m.From, Message{Kind: "ack",', 'Kind: "ack"'], { show: (f, a) => a === 2 && f.m.kind === 'list' && f.came, core: WRONG, say: { 2: ['here I am', 'plain'] } }, { key: true });
  sim.run(59000); e.mark(); sim.run(1000); const dead = sim.count(three, DEAD), n = sim.running().length - 1; step('**Dead, on all six.** A line only changes when the news is worse, and alive is not worse than dead.', ['v1-hear', 'if !known || m.Status > old.Status {', 'm.Status > old.Status'], { show: (f, a) => a === 2 && f.m.kind === 'list' && f.came, core: { ...WRONG, sub: 'a minute later' } }, { sound: 'no', key: true, ask: { text: 'cache.03 works, and tells everybody so. **What stands on the other six lists a minute later?**', options: [['alive on all', 'alive'], ['dead on all', 'dead'], ['some this, some that', 'both']], truth: dead === n ? 'dead' : dead ? 'both' : 'alive' } });
  return { steps: e.steps, end: { bad: true, say: '<b>A healthy server is out, for ever.</b> Four seconds of silence were enough, and it had no chance to object.', go: 'Next: v2, a suspect may object' } };
}

function v2() {
  const e = episode(2, 5), { sim, step } = e, [three, five] = [sim.order[2], sim.order[4]], H = 'v2-hear', L = 'v2-look';
  e.warm(2000); e.pause(2); step('Once more cache.03 stands still, for four seconds.', [L, 'silent := n.members[n.check.next(now)]', 'n.check.next(now)'], { core: WRONG }, { sound: 'off' });
  sim.run(1900); step('cache.04 gets no answer, not even through two helpers. **But now it only writes: suspect.**', [L, 'silent.Status = Suspect', 'Suspect'], { show: (f, a, b) => (f.m.kind === 'ping' && b === 2 && (a === 3 || f.m.for === sim.order[3]) && f.left < sim.now - 700) || (f.m.kind === 'ask' && f.m.target === three && a === 3), core: WRONG, focus: 3, own: true }, { key: true });
  sim.run(400); step('The suspicion gets around. **And on every list a clock starts to run: five seconds.**', ['v2-clock', 'n.suspects[m.Addr] = now', 'now'], { show: about(three), core: WRONG });
  sim.run(1700); const mail = e.log.filter((f) => f.to === three && f.m.news?.some(([a, l]) => a === three && l[0] === SUSPECT)).slice(-1)[0]; e.log.push({ ...mail, id: 'mail', nobody: false, came: 1 }); step('Then cache.03 goes on. It reads its mail, **and one of the lists says about itself: suspect.**', [H, 'if m.Addr == n.addr {', 'm.Addr == n.addr'], { show: (f) => f.id === 'mail', stay: true, state: { 2: 'on' }, focus: 2, core: WRONG, say: { 2: ['me?', 'plain'] } }, { sound: 'ride' });
  e.resume(2); step('**It objects: I am here.** And it raises its number to 1. Nobody else may do that.', [H, 'm.Incarnation++', 'm.Incarnation++'], { core: WRONG, focus: 2, say: { 2: ['I am here, number 1', 'gold'] } }, { sound: 'hit', key: true });
  sim.until(5000, sim.right); const line = sim.says(sim.order[0], three); step('**The higher number, always.** So it does not matter which message comes first.', [H, 'newer := m.Incarnation > old.Incarnation', 'm.Incarnation > old.Incarnation'], { show: about(three), core: WRONG }, { sound: 'yes', key: true, ask: { text: 'Two kinds of messages are on their way: "suspect, number 0" and "alive, number 1". **Which one wins?**', options: [['the one that comes last', 'last'], ['the bad news', 'bad'], ['the higher number', 'number']], truth: line[0] === ALIVE && line[1] === 1 ? 'number' : 'last' } });
  sim.run(1000); e.mark(); e.crash(4); step('And when a server is really dead? **cache.05 loses its power.**', [L, 'silent := n.members[n.check.next(now)]', 'n.check.next(now)'], { core: WRONG }, { sound: 'off' });
  sim.run(2700); step('It becomes a suspect too. The clocks run, **and nobody objects.**', ['v2-clock', 'n.suspects[m.Addr] = now', 'now'], { show: about(five), core: WRONG, own: true }, { sound: 'step' });
  sim.until(9000, sim.right); step('Five seconds are over. **Now it is dead, on every list.**', [L, 'dead.Status = Dead', 'Dead'], { core: WRONG }, { sound: 'hit', key: true });
  sim.run(1000); e.mark(); e.restart(4); sim.run(300); step('It starts again, and has forgotten everything. It does not even know that it was gone.', [H, 'old, known := n.members[m.Addr]', 'known'], { core: WRONG }, { sound: 'step' });
  sim.until(9000, sim.right); step('The first list that it gets says: cache.05 is dead. **So it objects with number 1, and that beats even dead.**', [H, 'newer := m.Incarnation > old.Incarnation', 'm.Incarnation > old.Incarnation'], { show: about(five), core: WRONG }, { sound: 'yes', key: true });
  sim.run(1500); e.mark(); sim.run(500); step('All lists are right, and nothing happens. **But each of them still goes out, six times a second.**', ['v0-tick', 'list := Message{Kind: "list", News: n.Members()}', 'n.Members()'], { show: (f) => f.m.kind === 'list' && f.came, core: WRONG }, { sound: 'ride' });
  e.crowd(`With 100 servers the list is longer, and more of them send it. **${COST[0]} KB a second from each one, and nothing in it is new.**`, ['v0-tick', 'n.send(peer, list)', 'n.send(peer, list)'], Array.from({ length: 100 }, () => ({ s: 0 })), { flies: chatter(3, 520, true), core: { big: `${COST[0]} KB`, words: 'a second, from every server', tone: 'bad' } }, { sound: 'no', key: true });
  return { steps: e.steps, end: { bad: true, say: '<b>The lists are right, but the servers never stop talking.</b> Most of the time there is nothing new to say.', go: 'Next: v3, only the news' } };
}

function v3() {
  const e = episode(3, 5), { sim, step } = e, five = sim.order[4], S = 'v3-send', N = 'm.News = append(m.News, n.rumors[i].Member)', plain = (f) => f.m.kind === 'ping' || f.m.kind === 'ack';
  e.warm(1000); sim.run(1000); step('Nobody sends lists any more. **Only the questions and the answers are left.** They go out anyway.', [S, 'n.wire(to, m)', 'n.wire(to, m)'], { show: (f) => plain(f) && !f.m.for && f.came, core: WRONG }, { sound: 'ride' });
  e.crash(4); step('cache.05 loses its power.', ['v2-hear', 'old, known := n.members[m.Addr]', 'known'], { core: WRONG }, { sound: 'off' });
  sim.run(1650); step('cache.03 gets no answer, and writes: suspect. **That is news. It waits for the next message that goes out.**', ['v3-learn', 'n.spread(n.members[m.Addr])', 'n.spread'], { show: (f, a, b) => (b === 4 && f.m.kind === 'ping') || (f.m.kind === 'ask' && f.m.target === five), about: 4, waits: true, own: true, focus: 2, core: WRONG }, { key: true });
  sim.run(150); step('Now cache.08 asks cache.03: are you there? **And the answer takes the news along.**', [S, N, 'append(m.News, n.rumors[i].Member)'], { show: (f, a, b) => (a === 7 && b === 2 && f.m.kind === 'ping') || (a === 2 && b === 7), about: 4, waits: true, focus: 2, core: WRONG }, { sound: 'hit', key: true });
  sim.until(9000, () => sim.count(five, SUSPECT) === 7); step('Whoever hears it tells it on, in the same way. **Not one message more than before.**', ['v3-learn', 'if n.hear(now, m) {', 'n.hear(now, m)'], { show: about(five), about: 4, waits: true, core: WRONG }, { sound: 'ride' });
  sim.until(9000, sim.right); step('Nobody has objected for five seconds. **Dead is news again,** and takes the same way.', ['v3-learn', 'n.spread(n.members[m.Addr])', 'n.spread'], { show: about(five), about: 4, waits: true, core: WRONG }, { sound: 'yes', key: true });
  sim.run(9000); step('Each server tells a piece of news twelve times. **Then it has been told often enough, and it is quiet again.**', ['v3-old', 'return r.told >= 3*bits.Len(uint(len(n.members)))', 'r.told'], { show: (f) => plain(f) && !f.m.for && f.came && f.left > sim.now - 1000, about: 4, waits: true, core: WRONG });
  e.crowd(`With 100 servers and nothing happening, each one now sends **${COST[1]} KB a second** instead of ${COST[0]}.`, ['v3-list', 'n.send(peer, Message{Kind: "list?"})', 'n.send'], Array.from({ length: 100 }, () => ({ s: 0 })), { flies: chatter(1, 620, false), core: { big: `${COST[1]} KB`, words: 'a second, from every server', tone: 'good' } }, { sound: 'yes', key: true });
  return { steps: e.steps, end: { say: '<b>Every list is right, and it is quiet.</b> Only the news travel, on messages that had to go anyway.', go: null } };
}

export const stories = [v0, v1, v2, v3];
