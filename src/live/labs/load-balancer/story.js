/* The four episodes, one for each version. Each runs the small system of balance.js, so every pile, every error and every
   answer to a question comes out of it. A new visitor asks every 14 ms here (70 a second), a setting. */
import { createSim } from './balance.js';
import { nameOf, photo, scene } from './picture.js';

const SLOW = 500, STORM = 3000;

/* one episode: step() writes down a sentence, a line of code and the picture after it */
function episode(version) {
  const sim = createSim({ version }), steps = []; let due = 0, gone = [], marks = [[0, 0, 0]];
  const note = () => { for (const n of sim.take()) { if (n.what === 'good' || n.what === 'bad') gone.push({ k: nameOf(n.r), s: n.server, bad: n.what === 'bad', t: sim.now }); if (n.what === 'nobody' && !n.r.second) gone.push({ k: nameOf(n.r), s: -1, bad: true, t: sim.now }); } marks.push([sim.now, sim.good, sim.failed]); if (marks.length > 400) marks = marks.slice(-260); };
  /* dt ms pass, with `rate` visitors a second */
  const run = (dt, rate = 70) => { for (let t = 0; t < dt; t += 5) { due += rate / 200; const ask = due >= 1; if (ask) due--; sim.step(ask); note(); } };
  const ask = (n = 1) => { for (let i = 0; i < n; i++) { sim.step(true); note(); } };
  const until = (stop, rate = 70, most = 30000) => { let t = 0; while (!stop() && t < most) { run(5, rate); t += 5; } return t; };
  /* what left in the last moments: the answered below a tube, the burst beside it */
  const left = () => { const out = []; for (const s of [-1, 0, 1, 2]) for (const bad of [false, true]) gone.filter((g) => g.s === s && g.bad === bad && sim.now - g.t <= 130).slice(bad ? -4 : -3).forEach((g, j) => out.push({ ...g, j })); return out; };
  const lastSecond = () => { const then = marks.findLast(([t]) => t <= sim.now - 1000) || marks[0]; return [sim.good - then[1], sim.good - then[1] + sim.failed - then[2]]; };
  const step = (say, at, { ask: question, sound = 'step', key = false, line = false, change, ...more } = {}) => {
    const state = photo(sim, { gone: left(), line: line ? lastSecond() : null, ...more }); change?.(state);
    steps.push({ say, at, view: scene(state), ask: question, sound, key });
  };
  return { sim, steps, run, ask, until, step, lastSecond, gone: () => gone };
}

function v0() {
  const e = episode(0), { sim, run, ask, step } = e, P = 'v0-pick';
  step('Visitors open the pages of a shop. Three servers can answer, A, B and C. Somebody has to choose for every request.', null, { flow: .6, says: 'A page, please' });
  ask(); step('The simplest way: in turns. The first request goes to A.', [P, 'b.servers[b.turn', 'b.turn%len(b.servers)'], { flow: .6 });
  ask(); run(15, 0); ask(); step('The next one goes to B, the one after that to C. Then A again.', [P, 'b.turn++', 'b.turn++'], { flow: .6 });
  run(500); step('A server works on four requests at a time, a tenth of a second each. Answered ones leave at the foot.', [P, 's.Open++', 's.Open++'], { flow: .6, line: true, sound: 'yes' });
  sim.servers[1].work = SLOW; run(300); step('Now server B gets slow: half a second for each request. The pointer does not notice.', [P, 'b.servers[b.turn', 'b.turn%len(b.servers)'], { flow: .6, key: true, sound: 'off' });
  run(10000); const n = sim.inside(1).length;
  step(`Ten seconds later, B holds ${n} requests. It can finish 8 a second, and every turn brings it 23.`, [P, 's := b.servers', 'b.turn'], { flow: .6, line: true, sound: 'no', key: true,
    ask: { text: 'B is slow, and still gets every third request. **How many are inside B ten seconds later?**', options: [['About 3', 0], ['About 15', 1], ['More than 100', 2]], truth: n < 8 ? 0 : n < 60 ? 1 : 2 } });
  run(3000); const [good, all] = e.lastSecond();
  step(`Visitors give up after a second. In the last second, ${good} of ${all} got an answer.`, [P, 'return s', 'return s'], { flow: .6, line: true, sound: 'no', key: true });
  return { steps: e.steps, end: { bad: true, say: '<b>Every server gets the same share, fast or slow.</b> The slow one drowns in it.', go: 'Next: v1, the shortest pile' } };
}

function v1() {
  const e = episode(1), { sim, run, ask, step } = e, T = 'v1-take';
  run(500); sim.servers[1].work = SLOW; step('The same slow B. New: the balancer counts how many requests are open at every server.', [T, 'for _, s := range', 'range servers'], { flow: .6, line: true });
  run(400); step('The pointer swings to the lowest pile. When two are equal, they take turns.', [T, 's.Open < best.Open', 's.Open < best.Open'], { flow: .6, line: true });
  const before = sim.servers.map((s) => s.got); run(10000); const got = sim.servers.map((s, i) => s.got - before[i]), share = Math.round(100 * got[1] / (got[0] + got[1] + got[2]));
  step(`B keeps its requests longer, so it gets few new ones: ${share} of every 100. The three piles stay level.`, [T, 'best = s', 'best = s'], { flow: .6, line: true, sound: 'hit', key: true });
  step('Nobody told the balancer which server is slow. It only counted. All visitors get an answer.', [T, 'best.Open++', 'best.Open++'], { flow: .6, line: true, sound: 'yes' });
  sim.servers[1].work = 100; run(1000); const inB = sim.inside(1).map(nameOf); sim.crash(1); sim.last = 1;
  step('Then server B dies. It refuses every new connection at once.', [T, 's.Open < best.Open', 's.Open'], { flow: .6, sound: 'off', key: true, crash: inB, jolt: .5 });
  const b0 = sim.servers[1].got, a0 = sim.asked; e.until(() => sim.asked - a0 >= 30); const to = sim.servers[1].got - b0;
  step(`${to} of 30 went to B. A refused request ends at once, so B's pile is always empty, and empty looks free.`, [T, 's.Open < best.Open', 's.Open < best.Open'], { flow: .6, sound: 'no', key: true,
    ask: { text: 'B is dead. **Of the next 30 requests, how many does the pointer send to B?**', options: [['None', 0], ['About 10', 1], ['Nearly all', 2]], truth: to < 4 ? 0 : to < 18 ? 1 : 2 } });
  run(2000); const [good, all] = e.lastSecond();
  step(`They all burst there. In the last second, ${good} of ${all} visitors got an answer.`, [T, 'return best', 'return best'], { flow: .6, line: true, sound: 'no', key: true });
  return { steps: e.steps, end: { bad: true, say: '<b>The emptiest server is the dead one.</b> The pointer sticks to it.', go: 'Next: v2, a second try' } };
}

function v2() {
  const e = episode(2), { sim, run, ask, step } = e, A = 'v2-again', R = 'v2-trip';
  run(500); sim.crash(1); run(300); step('B is dead again. New: a request that fails gets a second try, before the visitor hears of it.', [R, 'if how != Bad', 'how != Bad'], { flow: .6, line: true });
  e.until(() => sim.last === 1, 0, 5) ; let hit = null; for (let i = 0; i < 40 && !hit; i++) { ask(); hit = e.gone().findLast((g) => g.bad && g.s === 1 && g.t === sim.now) || null; if (!hit) run(10, 0); }
  const burst = (state) => { const other = state.balls.find((b) => b.k === hit.k + 'b'); state.balls = state.balls.filter((b) => b.k !== hit.k + 'b'); if (other) state.n[other.s]--; state.ptr = 1; state.gone = state.gone.filter((g) => g.s !== 1); state.balls.push({ k: hit.k, s: 1, i: 0, kind: 'refused' }); };
  const flown = (state) => { for (const b of state.balls) if (b.k === hit.k + 'b') b.kind = 'again'; state.gone = state.gone.filter((g) => g.s !== 1); };
  step('This request goes to B, and B refuses it. The visitor has heard nothing yet.', [R, 'p.send(r, server)', 'p.send(r, server)'], { flow: .3, sound: 'no', change: burst });
  step('So it flies on to another server. That one has to be another: B still has the fewest.', [A, 'without(b.inTurn(), failed)', 'without(b.inTurn(), failed)'], { flow: .3, sound: 'ride', key: true, change: flown });
  run(3000); const [good, all] = e.lastSecond();
  step(`B is asked again and again, and refuses every time. Still, ${good} of ${all} visitors got an answer.`, [R, 'p.ask(func() *Server {', 'p.ask'], { flow: .6, line: true, sound: 'yes', key: true });
  sim.revive(1); run(500); step('B is back. Now all three servers get slow for a few seconds: a whole second for each request.', [R, 'resp, _, err = p.send(r, other)', 'p.send(r, other)'], { flow: .6, line: true, sound: 'off' });
  for (const s of sim.servers) s.work = 1000; run(1800);
  step('After a second a request runs out of time and comes again. The old one stays in the tube, in grey.', [A, 'return take(others)', 'take(others)'], { flow: .6, sound: 'no', key: true });
  run(STORM - 1800); for (const s of sim.servers) s.work = 100; run(60000); const n = sim.inside(0).length + sim.inside(1).length + sim.inside(2).length;
  step(`A minute later the tubes still hold ${n.toLocaleString('en-US')} requests. It does not end.`, [A, 'return take(others)', 'take(others)'], { flow: .6, line: true, sound: 'no', key: true,
    ask: { text: 'The servers are fast again. **When do the tubes get empty?**', options: [['Within a few seconds', 0], ['Within a minute', 1], ['Not at all', 2]], truth: n > 60 ? 2 : 0 } });
  const [g2, a2] = e.lastSecond();
  step(`A new request waits behind all the others, runs out of time and comes twice. ${g2} of ${a2} got an answer.`, [R, 'if how != Bad', 'how != Bad'], { flow: .6, line: true, sound: 'no', change: (state) => { state.ptr = 2; state.fresh = { k: 'new', s: 2 }; } });
  return { steps: e.steps, end: { bad: true, say: '<b>Second tries keep the storm alive.</b> Double work, long after the cause is gone.', go: 'Next: v3, a fuse and a jar' } };
}

function v3() {
  const e = episode(3), { sim, run, ask, until, step } = e, D = 'v3-done', T = 'v3-test', P = 'v3-pick', A = 'v3-again';
  run(600); sim.crash(1); step('New: a fuse beside each server, and a jar of coins for second tries. Then B dies again.', [D, 's.Out && !s.Testing', 's.Out'], { flow: .6, line: true, sound: 'off' });
  until(() => sim.servers[1].out); step("Five failures in a row, and B's fuse blows.", [D, 's.Fails >= MaxFails', 'MaxFails'], { flow: .6, sound: 'off', key: true });
  run(1500); step('The pointer jumps over B now. It gets nothing more, and every visitor gets an answer.', [P, 'take(b.notOut())', 'b.notOut()'], { flow: .6, line: true, sound: 'yes' });
  until(() => e.gone().at(-1)?.s === 1 && e.gone().at(-1).bad && e.gone().at(-1).t > sim.now - 5); const probe = e.gone().at(-1);
  step('Five seconds later one request goes to B as a test. One, and no more until it has ended.', [T, 's.Out && s.Open == 0', 's.Open == 0'], { flow: .3, key: true, change: (state) => {
    state.balls = state.balls.filter((b) => b.k !== probe.k + 'b'); state.gone = state.gone.filter((g) => g.k !== probe.k); state.balls.push({ k: probe.k, s: 1, i: 0, kind: 'test' }); state.n[1] = 1; state.ptr = 1; state.servers[1].testing = true; } });
  step('B refuses the test. That request gets a second try elsewhere, and B rests five more seconds.', [D, 's.Out, s.testAt = true', 'b.Now()+Rest'], { flow: .3, sound: 'no', change: (state) => { state.ptr = 1; state.gone = state.gone.filter((g) => g.s !== 1); state.balls.push({ k: probe.k, s: 1, i: 0, kind: 'refused' }); for (const b of state.balls) if (b.k === probe.k + 'b') b.kind = 'again'; } });
  sim.revive(1); until(() => !sim.servers[1].out); run(400); step('B comes back. Its next test gets an answer, and the fuse is whole again.', [D, 's.Fails, s.Out = 0, false', 's.Out = 0, false'], { flow: .6, line: true, sound: 'hit', key: true });
  for (const s of sim.servers) s.work = 1000; until(() => sim.servers.every((s) => s.out)); step('Now the storm: all three are slow for a few seconds. All three fuses blow.', [D, 's.Fails >= MaxFails', 'MaxFails'], { flow: .6, sound: 'off', key: true });
  run(1900); step('With every fuse blown, requests fail at once. Bad for visitors, good for servers: the tubes drain.', [P, 'take(b.notOut())', 'b.notOut()'], { flow: .6, line: true, sound: 'no' });
  for (const s of sim.servers) s.work = 100; const g0 = sim.good, wait = until(() => sim.good > g0 + 5); run(8000); const [good, all] = e.lastSecond();
  step(`Only the next tests find out, a few seconds later. Then the fuses are whole: ${good} of ${all} got an answer.`, [T, 'b.Now() >= s.testAt', 's.testAt'], { flow: .6, line: true, sound: 'yes', key: true,
    ask: { text: 'All fuses are blown, and now the servers are fast again. **When do visitors get answers?**', options: [['At once', 0], ['Only after a test', 1], ['Never again', 2]], truth: wait < 500 ? 0 : wait < 20000 ? 1 : 2 } });
  for (const s of sim.servers) s.errors = .5; run(200, 90); step('A bad hour: every second answer is an error. No server fails five times in a row, so no fuse blows.', [D, 'if how == Good', 'how == Good'], { flow: 1, line: true, sound: 'off', key: true });
  run(1500, 90); step('Every request puts a fifth of a coin in the jar. A second try takes a whole one. The jar runs empty.', [A, 'b.coins--', 'b.coins--'], { flow: 1, line: true, sound: 'soft', key: true });
  run(3000, 90); const before = [sim.second, sim.asked]; run(5000, 90); const two = Math.round(100 * (sim.second - before[0]) / (sim.asked - before[1]));
  step(`Now ${two} of 100 requests come twice. Some visitors get an error, but the tubes stay low.`, [A, 'b.coins < 1', 'b.coins < 1'], { flow: 1, line: true, sound: 'yes' });
  return { steps: e.steps, end: { bad: false, say: '<b>A balancer also has to know when to stop helping.</b>', go: null } };
}

export const stories = [v0, v1, v2, v3];

