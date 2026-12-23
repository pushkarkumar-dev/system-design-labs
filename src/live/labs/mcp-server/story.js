/* The four episodes, one for each version. Every message goes through the server of mcp.js, so every answer, question and
   stamp on the picture is what the lab's server gives. */
import { App, Copy, GPUS, asked, cluster, said } from './mcp.js';
import { scene } from './picture.js';

export const gpusOf = (c, work) => Array.from({ length: GPUS }, (_, i) => ({ job: i < 6 ? (c.running['big-model'] ? 0 : null) : (c.running['test-run'] ? 1 : null), test: work?.gpu === i + 1, ok: !!work && (work.gpu === null ? work.over && work.answer !== undefined : i + 1 < work.gpu) }));
export const jobsOf = (c, was, wait = 0) => ['big-model', 'test-run'].map((n) => { const j = c.running[n]; if (j) was[n] = [j.run, j.hours]; return [n, ...was[n], !j, wait]; });
const fresh = () => ({ 'big-model': [7, 214], 'test-run': [31, 2] });
export const listed = (c) => Object.keys(c.running).join(' and ');

function teller(version, names) {
  const c = cluster(), was = fresh(), s = { v: version, round: 0, apps: [], chips: [{ name: 'server' }], msgs: [], lines: [], web: null, note: null, dim: false, c, was }, steps = []; let n = 0, jobsAt = 0;
  s.apps = names.map((who) => ({ who, lines: [] }));
  const view = () => ({ v: s.v, apps: s.apps.map((p) => ({ ...p, lines: p.lines.map((l) => ({ ...l })), card: p.card && { ...p.card } })), chips: s.chips.map((q) => ({ ...q })), jobs: s.cols ? null : jobsOf(s.c, s.was, jobsAt), cols: s.cols?.map((col) => ({ title: col.title, short: col.short, jobs: jobsOf(col.c, col.was, jobsAt) })), gpus: gpusOf(s.c, s.work), msgs: s.msgs.map((m) => ({ ...m })), lines: s.lines.map((l) => ({ ...l })), web: s.web && { ...s.web }, note: s.note && { ...s.note }, dim: s.dim, pair: s.pair });
  const t = {
    s, steps,
    step(say, at, more = {}) {
      steps.push({ say, at, view: scene(view()), sound: 'step', ...more }); n++; jobsAt = 0;
      s.msgs = []; s.note = null; s.web = s.web && { ...s.web, wait: 0 }; for (const p of s.apps) { for (const l of p.lines) l.wait = 0; if (p.card) p.card.wait = 0; p.times = undefined; p.barWait = 0; } for (const q of s.chips) { q.hot = false; q.refused = false; q.sub = undefined; } return t;
    },
    say(i, text, short, kind = 'said', wait = 0) { s.apps[i].lines.push({ t: text, short, kind, wait }); return t; },
    /* one capsule. It stays where it arrives until the next step */
    msg(more) { s.msgs.push({ k: `${version}-${n}-${s.msgs.length}`, ms: 640, wait: 0, end: more.back ? .78 : .8, ...more }); return t; },
    way(app, more = {}, lane = 0, chip = 0) { s.lines = s.lines.filter((l) => !(l.app === app && l.lane === lane)); s.lines.push({ app, lane, chip, ...more }); return t; },
    jobsAt(ms) { jobsAt = ms; return t; },
  };
  return t;
}
const send = (copy, message) => copy.open(message);
const JOBS = 'big-model 214 h, test-run 2 h';

/* ---------- v0: a pipe ---------- */
function v0() {
  const t = teller(0, ['Ana']), { s } = t, a = new App(0), b = new App(0), server = new Copy(0, s.c);
  t.say(0, 'Which jobs are running?', 'Which jobs run?').step('Ana wants to know what runs on the GPUs. The app has started the server as **its own program**.', ['v0-serve', 'for line in lines:']);
  const m1 = a.tool('jobs'), w1 = send(server, m1); w1.end();
  t.say(0, 'jobs()', undefined, 'model').msg({ text: 'jobs', kind: 'call' }).step('The model can only write. It names a tool, and the app writes **one line** into the pipe.', ['v0-serve', 'message = parse(line)'], { sound: 'ride' });
  t.say(0, JOBS, undefined, 'back', 640).msg({ text: '2 jobs', kind: 'answer', back: true }).step('The server writes one line back. That is the whole protocol: **one message, one answer.**', ['handle', 'return answer(message, result)'], { sound: 'yes', key: true });
  const w2 = send(server, a.tool('check_gpus')); w2.go(); s.work = w2;
  t.say(0, 'Test all GPUs.').say(0, 'check_gpus()', 'check_gpus()', 'model').msg({ text: 'check_gpus', short: 'test', kind: 'call' }).step('Now all eight GPUs are tested, one after the other. The tool prints a line before each.', ['check-gpus', 'for gpu in range'], { sound: 'ride' });
  s.note = { text: `log: ${w2.printed[0]}`, short: 'to the log' }; t.step('Into a log. **One line has moved print() out of the pipe,** or the app would read it as an answer.', ['v0-main', 'sys.stdout = sys.stderr'], { key: true, ask: { text: 'The tool prints **testing GPU 1**, and the pipe carries the answers. **Where does that line go?**', options: [['Into the pipe', 'pipe'], ['Into a log', 'log'], ['Nowhere', 'gone']], truth: server.printsIntoPipe ? 'pipe' : w2.printed.length ? 'log' : 'gone' } });
  w2.go(); w2.go(); const m3 = a.tool('jobs'), w3 = send(server, m3);
  t.say(0, 'And the jobs?', 'The jobs?').msg({ text: 'jobs', kind: 'call', end: .62 }).step('Ana asks for the jobs while GPU 3 is tested. **The line has to wait in the pipe.**', ['v0-serve', 'answer = asyncio.run('], { sound: 'no', key: true });
  w2.end(); w3.end();
  t.say(0, said(w2.answer), 'all 8 work', 'back', 640).say(0, JOBS, undefined, 'back', 1900).msg({ text: 'all 8 work', short: '8 work', kind: 'answer', back: true }).msg({ text: '2 jobs', kind: 'answer', back: true, wait: 1300, end: .5 }).step('Only after GPU 8 does the server read the next line. **A quick call waited for a slow one.**', ['v0-serve', 'for line in lines:'], { sound: 'soft', key: true });
  /* a second app: it starts a server program of its own, with a memory of its own */
  const c2 = cluster(), was2 = fresh(), other = new Copy(0, c2);
  s.apps = [{ who: 'Ana', lines: [] }, { who: 'Ben', lines: [] }]; s.chips = [{ name: 'server 1', short: 'srv 1' }, { name: 'server 2', short: 'srv 2' }]; s.pair = true; s.work = null; s.cols = [{ title: "Ana's server knows", short: "Ana's server", c: s.c, was: s.was }, { title: "Ben's server knows", short: "Ben's server", c: c2, was: was2 }];
  t.step('Ben uses the same app. It starts **a second server**, with a memory of its own.', ['v0-main', 'serve(server, sys.stdin, pipe)'], { key: true });
  const w4 = send(server, a.tool('stop_job', { job: 'test-run' })); w4.end();
  t.jobsAt(700).say(0, 'Stop the test run.').say(0, said(w4.answer), undefined, 'back', 1300).msg({ text: 'stop_job', short: 'stop', kind: 'call' }).msg({ text: 'stopped', kind: 'answer', back: true, wait: 900 }).step('Ana has the test run stopped. There is no question, and Ana\'s server notes that it is gone.', ['tool-call', 'text, failed = await tool.function(']);
  const w5 = send(other, b.tool('jobs')); w5.end();
  t.say(1, 'Which jobs run?').say(1, JOBS, undefined, 'back', 1300).msg({ text: 'jobs', kind: 'call', app: 1, chip: 1 }).msg({ text: '2 jobs', kind: 'answer', back: true, app: 1, chip: 1, wait: 700 }).step('Ben asks which jobs run. **Ben\'s server still lists the test run.** It never heard of the stop.', ['handle', 'result = await method(params, call)'], { sound: 'no', key: true });
  return { steps: t.steps, end: { say: '<b>One line at a time, and one server for each app.</b> The server needs an address of its own.', go: 'Next: v1, an address', bad: true } };
}

/* ---------- v1: one address ---------- */
function v1() {
  const t = teller(1, ['Ana', 'Ben']), { s } = t, a = new App(1), b = new App(1), server = new Copy(1, s.c); s.pair = true;
  t.say(0, 'Test all GPUs.').step('Ana wants all GPUs tested. Now the server runs on its own, with **one address** for every app.', ['v1-post', 'message = parse(await request.body())']);
  const w1 = send(server, a.tool('check_gpus')); w1.go(); s.work = w1;
  t.say(0, 'check_gpus()', undefined, 'model').way(0, {}, -1).msg({ text: 'check_gpus', short: 'test', kind: 'call', lane: -1 }).step('Every message is a POST of its own. The server checks it at the door, then runs the tool.', ['v1-door', 'origin = headers.get("origin")'], { sound: 'ride', key: true });
  w1.go(); const w2 = send(server, b.tool('jobs')); w2.end(); const first = w2.over && !w1.over ? 'ben' : 'ana';
  t.say(1, 'Which jobs run?').say(1, JOBS, undefined, 'back', 1400).way(1, {}, 1).msg({ text: 'jobs', kind: 'call', app: 1, lane: 1 }).msg({ text: '2 jobs', kind: 'answer', app: 1, lane: 1, back: true, wait: 760 }).step('Ben does. Every POST has a connection of its own, so a quick call passes the slow one.', ['v1-post', 'return await self.respond(message)'], { sound: 'yes', key: true, ask: { text: 'Ben asks for the jobs while the test for Ana still runs. **Who gets an answer first?**', options: [['Ana, who came first', 'ana'], ['Ben', 'ben']], truth: first } });
  const stranger = new App(1).tool('check_gpus'), door = server.door({ Origin: 'http://bad.example' });
  s.web = { said: `${door}: not this page`, short: `${door}: no`, bad: true, wait: 700 }; s.chips[0] = { name: 'server', sub: String(door), refused: true };
  t.msg({ text: 'check_gpus', short: 'test', kind: 'bad', web: true, end: .86 }).step(`A web page in the same browser tries too. The browser says which page it is: **${door}**.`, ['v1-door', 'raise HTTPException(403'], { sound: 'hit', key: true }); stranger.id = 0;
  s.web = null; w1.go(); w1.go(); s.lines = s.lines.filter((l) => l.app === 0); s.lines[0].silent = '...';
  t.step('While the tool runs, the line to Ana is silent. Is it working, or does it hang?', ['v1-respond', 'answer = await self.server.handle(']);
  s.lines[0] = { app: 0, lane: -1, chip: 0, cut: true }; t.say(0, 'gave up', undefined, 'bad').step('After three GPUs Ana gives up, and the app closes the connection.', ['v1-respond', 'return reply(answer)'], { sound: 'off', key: true });
  w1.end(); s.note = { text: `${s.c.tested} GPUs tested, for nobody`, short: `${s.c.tested} tested`, bad: true };
  t.step(`The server does not notice. **All ${s.c.tested} GPUs are tested,** and nobody waits for the result.`, ['check-gpus', 'await self.test(gpu)'], { sound: 'no', key: true });
  return { steps: t.steps, end: { say: '<b>No sign of life, and hanging up stops nothing.</b> The answer has to become a stream.', go: 'Next: v2, a stream', bad: true } };
}

/* ---------- v2: the answer is a stream ---------- */
function v2() {
  const t = teller(2, ['Ana']), { s } = t, a = new App(2), server = new Copy(2, s.c), m1 = a.tool('check_gpus'), w1 = send(server, m1);
  t.say(0, 'Test all GPUs.').say(0, 'check_gpus()', undefined, 'model', 0).msg({ text: 'check_gpus', short: 'test', kind: 'call' }).way(0, { open: true }).step('The same test. Now the connection stays open, and the app asks to **hear how far it is**.', ['v2-respond', 'call = self.call_for(message)'], { sound: 'ride' });
  for (let i = 0; i < 4; i++) w1.go(); s.work = w1; const news = w1.news.map((e) => `${e.params.progress}/${e.params.total}`);
  s.apps[0].bar = news.length; s.apps[0].times = news.map((_, i) => 640 + i * 620); news.forEach((x, i) => t.msg({ text: x, kind: 'news', back: true, wait: i * 620, end: 1 - (news.length - i) * .16 }));
  t.step(`After each GPU a small message comes back: ${news.join(', ')}. Ana can see that it works.`, ['v2-progress', 'self.events.put_nowait('], { sound: 'ride', key: true });
  w1.stop(); s.lines[0] = { app: 0, lane: 0, chip: 0, cut: true }; s.apps[0].bar = news.length; s.note = { text: `stopped at ${s.c.tested}`, short: `stop at ${s.c.tested}` };
  t.say(0, 'hung up', undefined, 'bad').step(`${['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'][s.c.tested]}. Closing the connection cancels the work at the place where it waits.`, ['v2-stream', 'work.cancel()'], { sound: 'off', key: true, ask: { text: 'Ana closes the connection now, after the third message. **How many GPUs get tested in the end?**', options: [['3', 3], ['4', 4], ['All 8', 8]], truth: s.c.tested } });
  s.lines = []; s.work = null; s.apps[0].bar = null; s.apps[0].lines = [];
  const m2 = a.tool('stop_job', { job: 'big-model' });
  t.say(0, 'Stop my test run.', 'Stop my test.').say(0, 'stop_job(big-model)', 'stop(big)', 'model', 700).msg({ text: 'stop_job big-model', short: 'stop big', kind: 'call', wait: 900, end: .7 }).way(0, { open: true }).step('Now Ana wants the test run stopped. But the model names **the wrong job**.', ['tool-call', 'check(arguments, tool.schema)'], { sound: 'ride' });
  const hours = s.c.running['big-model'].hours, w2 = send(server, m2); w2.end();
  s.note = { text: `${hours} hours lost`, short: `${hours} h lost`, bad: true, wait: 300 }; t.jobsAt(250).step(`The server does as it is told. **Six fans stop, and ${hours} hours of work are gone.**`, ['cluster-stop', 'del self.running[job]'], { sound: 'hit', key: true });
  t.say(0, said(w2.answer), undefined, 'bad', 640).msg({ text: 'stopped', kind: 'answer', back: true }).step(`Nobody was asked. Only the server knew that this job had run for ${hours} hours.`, ['cluster-stop', 'now = self.running[job]'], { sound: 'no', key: true });
  return { steps: t.steps, end: { say: `<b>${hours} hours lost to one wrong word.</b> Before such a thing, the server has to ask.`, go: 'Next: v3, ask first', bad: true } };
}

/* ---------- v3: the server asks ---------- */
function v3() {
  const t = teller(3, ['Ana']), { s } = t, a = new App(3), server = new Copy(3, s.c), m1 = a.tool('stop_job', { job: 'big-model' });
  t.say(0, 'Stop my test run.', 'Stop my test.').say(0, 'stop_job(big-model)', 'stop(big)', 'model').msg({ text: 'stop_job big-model', short: 'stop big', kind: 'call', end: .7 }).way(0, { open: true }).step('The same slip: Ana means the test run, and the model names the big job.', ['cluster-stop', 'now = self.running[job]'], { sound: 'ride' });
  const w1 = send(server, m1); w1.end(); const q = asked(w1.answer), mark = w1.stamp.slice(0, 6), ask1 = { text: q, short: 'Stop big-model, run 7? 214 h lost.', n: 1 };
  s.apps[0].card = { ...ask1, wait: 800 }; s.lines = [];
  t.msg({ text: 'sure?', kind: 'ask', stamp: true, back: true, end: .86 }).step('This time the tool asks first. The server **ends the call** with a question instead of a result.', ['v3-ask', 'raise Question(question, seal)'], { sound: 'soft', key: true });
  s.note = { text: `stamp ${mark}`, short: mark }; t.msg({ text: 'sure?', kind: 'ask', stamp: true, back: true, end: .86, ms: 1, now: true }).step('The question carries a stamp: made from the tool, its arguments and the words, with a secret.', ['v3-seal', 'return hmac.new('], { key: true });
  /* a server that has never seen the first call takes the answer: so nothing was kept */
  const probe = new Copy(3, cluster()).open(a.again(m1, w1.answer, true)).end(), kept = said(probe) === 'big-model is stopped' ? 'nothing' : 'call'; a.number -= 1;
  s.dim = true; s.note = { text: 'nothing kept', short: 'no memory' };
  t.step('**Nothing.** The server could be started again now. All it needs comes back with the answer.', ['v3-handle', 'return answer(message, question.result)'], { sound: 'off', key: true, ask: { text: 'Ana is reading the question, maybe for an hour. **What does the server keep in the meantime?**', options: [['The open call', 'call'], ['The question', 'question'], ['Nothing', 'nothing']], truth: kept } });
  s.dim = false; const m2 = a.again(m1, w1.answer, false); s.apps[0].card = { ...ask1, answer: 'no' };
  t.msg({ text: 'stop_job + no', short: 'no', kind: 'call', stamp: true, wait: 250, end: .74 }).way(0, { open: true }).step('Ana says no. The app sends **the whole call once more**, now with the no and the stamp.', ['v3-ask', 'said = self.params.get("inputResponses"'], { sound: 'ride' });
  const w2 = send(server, m2); w2.end(); s.apps[0].card = null; s.apps[0].lines = [];
  t.say(0, said(w2.answer), undefined, 'back', 640).msg({ text: 'goes on', kind: 'answer', back: true }).step('The tool starts at its first line again, finds the no, and the big job goes on.', ['cluster-stop', 'return f"{job} goes on'], { sound: 'yes', key: true });
  const m3 = a.tool('stop_job', { job: 'test-run' }), w3 = send(server, m3); w3.end(); const ask3 = { text: asked(w3.answer), short: 'Stop test-run, run 31? 2 h lost.', n: 3 };
  s.lines = []; s.apps[0].lines = []; s.apps[0].card = { ...ask3, wait: 1500 };
  t.say(0, 'Yes, the test run.').msg({ text: 'stop_job test-run', short: 'stop test', kind: 'call', end: .7 }).msg({ text: 'sure?', kind: 'ask', stamp: true, back: true, wait: 800, end: .86 }).step('Now the right job. The server asks again, this time about **test-run, run 31**.', ['cluster-stop', 'if not await call.ask('], { sound: 'soft' });
  s.chips = [{ name: 'copy 1' }, { name: 'copy 2' }]; s.apps[0].card = { ...ask3, answer: 'yes' }; const other = new Copy(3, s.c), m4 = a.again(m3, w3.answer, true);
  t.msg({ text: 'stop_job + yes', short: 'yes', kind: 'call', stamp: true, chip: 1, wait: 250, end: .74 }).way(0, { open: true }, 0, 1).step('Ana says yes. By chance the call reaches **another copy** of the server.', ['serve-secret', 'secret = os.environ.get("MCP_SECRET")'], { sound: 'ride', key: true });
  const w4 = send(other, m4); w4.end(); s.apps[0].card = null; s.chips[1] = { name: 'copy 2', hot: true }; s.note = { text: `same stamp: ${w4.stamp.slice(0, 6)}`, short: w4.stamp.slice(0, 6) };
  t.jobsAt(300).say(0, said(w4.answer), undefined, 'back', 900).msg({ text: 'stopped', kind: 'answer', back: true, chip: 1, wait: 300 }).step('It makes the stamp again from the call and compares. Same secret, same stamp: **it stops**.', ['v3-ask', 'if said and same('], { sound: 'yes', key: true });
  s.lines = []; s.apps[0].lines = []; s.c.running['test-run'] = { run: 32, hours: 1 };
  const m5 = a.tool('stop_job', { job: 'test-run' }), w5 = send(server, m5); w5.end(); const ask5 = { text: asked(w5.answer), short: 'Stop test-run, run 32? 1 h lost.', n: 5 };
  s.apps[0].card = { ...ask5 }; s.c.running['test-run'] = { run: 33, hours: 0 };
  t.jobsAt(700).step('Another day. While Ana thinks about **run 32**, somebody starts the job again: run 33.', ['cluster-stop', 'now = self.running[job]']);
  const w6 = send(other, a.again(m5, w5.answer, true)); w6.end(); const again = asked(w6.answer);
  s.apps[0].card = { text: again, short: 'Stop test-run, run 33? 0 h lost.', n: 6, wait: 1500 }; s.note = { text: 'the yes does not fit', short: 'no fit', wait: 700 };
  t.msg({ text: 'stop_job + yes', short: 'yes', kind: 'call', stamp: true, chip: 1, end: .74 }).msg({ text: 'sure?', kind: 'ask', stamp: true, back: true, chip: 1, wait: 800, end: .86 }).step('The old yes does not count. The question is another one now, so the stamp does not fit.', ['v3-ask', 'if said and same('], { sound: 'no', key: true });
  return { steps: t.steps, end: { say: '<b>Asked first, stamped, and nothing kept in between.</b> That is a whole server. Now break it.', go: null } };
}
export const stories = [v0, v1, v2, v3];
