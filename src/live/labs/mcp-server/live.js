/* The server under traffic, for "Break it" and the missions. Ana's app keeps asking for the jobs, and every accident runs
   through the server of mcp.js. The times are settings of this simulation. */
import { App, Copy, GPUS, SECRET, asked, cluster, said } from './mcp.js';
import { gpusOf, jobsOf } from './story.js';
import { scene } from './picture.js';

const FLY = .6, QUICK = .3, GPU = .55, DT = .05;

export function createLive({ version = 1, copies = 1, how = {}, same = null, random = Math.random } = {}) {
  const live = { version, copies, result: null };
  let c, was, servers, app, lines, queue, works, flights, events = [], next = .4, armed = null, harm = null, guess = null, guessing = false, asking = null, card = null, web = null, note = null, waited = 0, nobody = 0, turn = 0, shown = 0, n = 0;
  const count = () => (version ? live.copies : 1);
  function reset() {
    c = same?.cluster && !n ? same.cluster : cluster(); was = { 'big-model': [7, 214], 'test-run': [31, 2] }; app = new App(version); lines = []; queue = []; works = []; flights = []; card = null; web = null; note = null;
    servers = Array.from({ length: count() }, (_, i) => new Copy(version, c, { secret: how.ownSecret ? `${SECRET} ${i}` : SECRET, printsIntoPipe: !!how.printsIntoPipe && !version }));
  }
  reset();
  const hear = (t, short, kind = 'said') => { lines.push({ t, short, kind }); if (lines.length > 6) lines.shift(); };
  const fly = (more, done) => { flights.push({ k: `f${n++}`, t: 0, done, ...more }); };
  /* one call: from the app to a copy of the server. Behind an address the copies take turns */
  function call(message, text, short, tag, more = {}) {
    const chip = turn++ % servers.length, job = { message, chip, tag, t: 0, work: null, gpu: 0, gone: false };
    fly({ text, short, kind: 'call', chip, ...more }, () => { if (version) start(job); else queue.push(job); });
    return job;
  }
  function start(job) { job.work = servers[job.chip].open(job.message); job.t = 0; works.push(job); }
  const slow = (job) => job.message.params.name === 'check_gpus';
  function finish(job) {
    works.splice(works.indexOf(job), 1); const reply = job.work.answer; if (job.gone || !reply) return;
    const question = asked(reply), text = question ? 'sure?' : slow(job) ? 'all 8 work' : job.message.params.name === 'jobs' ? `${Object.keys(c.running).length} jobs` : said(reply).includes('goes on') ? 'goes on' : 'stopped';
    fly({ text, short: question ? 'sure?' : slow(job) ? '8 work' : text, kind: question ? 'ask' : 'answer', stamp: !!question, back: true, chip: job.chip }, () => arrived(job, reply, question));
  }
  function arrived(job, reply, question) {
    if (question) { card = { job, reply, text: question, n: ++asking.times, answer: null, age: 0 }; if (asking.times > 3) { card = null; end(1, { lost: true }); } return; }
    if (job.message.params.name !== 'jobs') hear(said(reply), slow(job) ? 'all 8 work' : undefined, 'back');
    if (job.tag === 'quick' && harm?.id === 'slow') harm.answered++;
    if (job.tag === 'wrong') { if (version < 3) end(214); else end(0, { choice: harm.choice }); }
  }
  function end(broken, more = {}) {
    if (!harm) return; const r = { harm: harm.id, broken, version, ...more }; if (guess !== null) { r.right = guess === truth(r); events.push([r.right ? 'yes' : 'no']); }
    harm = guess = asking = null; live.result = r; shown = 0; events.push(['result', r]);
  }
  /* Ana says yes or no: the whole call goes again, with the answer and the stamp */
  function answer(yes) {
    if (!card || card.answer) return; card.answer = yes ? 'yes' : 'no'; if (harm) harm.choice = card.answer; const message = app.again(card.job.message, card.reply, yes);
    call(message, yes ? 'stop_job + yes' : 'stop_job + no', card.answer, card.job.tag, { stamp: true }); events.push(['step', .6]); card.age = 0;
  }

  /* ---------- the five accidents. Each of them starts at once ---------- */
  const BEGIN = {
    print() { harm.job = call(app.tool('check_gpus'), 'check_gpus', 'test', 'test'); hear('Test all GPUs.'); },
    slow() { harm.job = call(app.tool('check_gpus'), 'check_gpus', 'test', 'test'); hear('Test all GPUs.'); harm.answered = 0; harm.sent = 0; },
    hang() { harm.job = call(app.tool('check_gpus'), 'check_gpus', 'test', 'test'); hear('Test all GPUs.'); },
    wrong() { asking = { times: 0 }; hear('Stop my test run.', 'Stop my test.'); hear('stop_job(big-model)', 'stop(big)', 'model'); if (!c.running['big-model']) c.running['big-model'] = { run: ++was['big-model'][0], hours: 214 }; call(app.tool('stop_job', { job: 'big-model' }), 'stop_job big-model', 'stop big', 'wrong'); },
    web() { const door = servers[0].door({ Origin: 'http://bad.example' }); web = { said: 'calls...', short: 'calls...' }; fly({ text: 'check_gpus', short: 'test', kind: 'bad', web: true, chip: 0 }, () => { harm.door = door; web = door ? { said: `${door}: not this page`, short: `${door}: no`, bad: true } : { said: 'no address', short: 'no way', bad: true }; harm.wait = .9; }); },
  };
  for (const id in BEGIN) live[id] = () => { if (works.some(slow) || flights.some((f) => f.text === 'check_gpus')) reset(); armed = null; guess = null; live.result = null; web = note = card = null; harm = { id, t: 0 }; BEGIN[id](); events.push(['ride']); };

  function judge(dt) {
    if (!harm) return; harm.t += dt; const job = harm.job;
    if (harm.id === 'web' && harm.wait !== undefined) { harm.wait -= dt; if (harm.wait <= 0) end(0); }
    if (harm?.id === 'print' && job?.work?.printed.length) { if (harm.wait === undefined) { harm.wait = 1.4; const line = job.work.printed[0]; if (servers[0].printsIntoPipe) { harm.broke = 1; job.gone = true; fly({ text: line, short: 'testing', kind: 'print', back: true, chip: 0 }, () => { hear(`${line}: not an answer`, 'broken line', 'bad'); events.push(['off']); }); } else note = { text: version ? `log: ${line}` : `log, not the pipe: ${line}`, short: 'to the log' }; } else { harm.wait -= dt; if (harm.wait <= 0) end(harm.broke || 0); } }
    if (harm?.id === 'slow' && job) {
      const here = version ? !!job.work : works.includes(job);
      if (here && harm.sent < 2 && harm.t > 1 + harm.sent * .35) { harm.sent++; call(app.tool('jobs'), 'jobs', undefined, 'quick'); hear('And the jobs?', 'The jobs?'); }
      if (harm.sent === 2 && harm.answered >= 2) end(0); else if (queue.filter((q) => q.tag === 'quick').length === 2) { harm.stuck = (harm.stuck || 0) + dt; if (harm.stuck > 1.2) end(2); }
    }
    if (harm?.id === 'hang' && job?.work) {
      if (!harm.up && job.work.gpu >= 4) {
        harm.up = true; hear('hung up', undefined, 'bad'); events.push(['off']); job.gone = true; job.done = c.tested;
        if (version >= 2) { job.work.stop(); works.splice(works.indexOf(job), 1); harm.wait = 1; } else if (!version) fly({ text: 'stop', kind: 'no', chip: 0 }, () => {});
      }
      if (harm.up && harm.wait !== undefined) { harm.wait -= dt; if (harm.wait <= 0) end(0); } else if (harm.up && job.work.over) { nobody += c.tested - job.done; end(c.tested - job.done); }
    }
  }
  function step(dt) {
    for (const f of [...flights]) { f.t += dt; if (f.t >= FLY) { flights.splice(flights.indexOf(f), 1); f.done(); } }
    if (!version && !works.length && queue.length) start(queue.shift());
    for (const job of [...works]) { job.t += dt; if (slow(job)) { if (!job.work.gpu) job.work.go(); if (job.t >= GPU) { job.t = 0; const before = job.work.news.length; job.work.go(); const news = job.work.news[before]; if (news) fly({ text: `${news.params.progress}/8`, kind: 'news', back: true, chip: job.chip }, () => {}); } if (job.work.over) finish(job); } else if (job.t >= QUICK) { job.work.end(); if (job.tag === 'wrong' && !asked(job.work.answer) && said(job.work.answer) === 'big-model is stopped') { events.push(['hit']); } finish(job); } }
    judge(dt);
    if (card) { card.age += dt; if (card.answer && card.age > .7) card = null; }
    next -= dt; if (next <= 0) { next = 1.3 + random(); if (!harm && !card && queue.length + flights.length + works.length < 2) call(app.tool('jobs'), 'jobs', undefined, 'jobs'); }
    waited = queue.length;
    if (!harm && !card && !works.length && !flights.length && !c.running['big-model'] && shown > 6) c.running['big-model'] = { run: ++was['big-model'][0], hours: 214 };
  }
  let rest = 0;
  live.tick = (dt) => { shown += dt; if (live.result && shown > 14) live.result = null; if (guessing && harm && guess === null && !(harm.id === 'wrong' && version === 3) && harm.t > .5) return; rest += dt; while (rest >= DT) { rest -= DT; step(DT); if (guessing && harm && guess === null && !(harm.id === 'wrong' && version === 3) && harm.t > .5) { rest = 0; break; } } };
  live.events = () => { const l = events; events = []; return l; };
  live.changed = () => { harm = asking = guess = null; live.result = null; reset(); };
  live.can = (what) => !!card && !card.answer && (what === 'yes' || what === 'no');
  live.press = (what) => { if (live.can(what)) answer(what === 'yes'); };
  Object.defineProperties(live, { busy: { get: () => !!(armed || harm) }, cluster: { get: () => c } });
  live.meters = () => { const hours = Object.values(c.running).reduce((a, j) => a + j.hours, 0); return [[String(waited), waited > 1], [`${nobody} GPUs`, nobody > 0], [`${hours} h`, hours < 216]]; };

  live.view = (room) => {
    const msgs = flights.map((f) => ({ ...f, done: undefined, p: Math.min(1, f.t / FLY), end: .84 }));
    queue.forEach((q, i) => msgs.push({ k: `q${q.message.id}`, text: q.message.params.name, short: q.message.params.name === 'jobs' ? 'jobs' : 'test', kind: 'call', p: 1, end: Math.max(.2, .8 - i * .24) }));
    const ways = [], open = new Set(); if (version) for (const job of works) if (slow(job) && !job.gone && !open.has(job.chip)) { open.add(job.chip); ways.push({ app: 0, chip: job.chip, lane: 0, open: version >= 2, silent: version === 1 ? '...' : undefined }); }
    if (version === 1 && harm?.up) ways.push({ app: 0, chip: 0, lane: 1, cut: true });
    const test = works.find(slow), view = scene({
      v: version, press: true, quick: true, c, apps: [{ who: 'Ana', lines, bar: version >= 2 && test && !test.gone ? test.work.news.length : null, card: card && { text: card.text, short: `Stop big-model, run ${was['big-model'][0]}? ${was['big-model'][1]} h lost.`, n: card.n, answer: card.answer } }],
      chips: servers.map((s, i) => ({ name: servers.length > 1 ? `copy ${i + 1}` : 'server', hot: works.some((j) => j.chip === i), sub: web?.bad && i === 0 && harm?.door ? String(harm.door) : undefined, refused: !!(web?.bad && i === 0) })),
      jobs: jobsOf(c, was), gpus: gpusOf(c, test?.work), msgs, lines: ways, web, note, dim: version === 3 && !!card && !card.answer && !works.length,
    })(room); return view;
  };

  live.tell = ({ guessing: g = false, to = () => {}, task = false } = {}) => {
    guessing = g; const is = (text, ...acts) => ({ text, acts });
    if (card && !card.answer) return { text: `${card.n > 1 ? `Asked again, for the ${card.n === 2 ? '2nd' : '3rd'} time. ` : ''}The server asks: **Stop big-model, run ${was['big-model'][0]}? ${was['big-model'][1]} hours of work are lost.** What does Ana say?`, ask: true, acts: [['Yes', () => answer(true)], ['No', () => answer(false)]] };
    if (harm && g && guess === null && !(harm.id === 'wrong' && version === 3) && harm.t > .5) { const [text, options] = QUESTIONS[harm.id]; return { text, ask: true, acts: options.map(([words, v]) => [words, () => { guess = v; }]) }; }
    if (harm) return is({ print: 'The test prints a line before every GPU. **Where does it go?**', slow: 'A test of all GPUs runs, and two quick calls come behind it.', hang: harm.up ? '**Ana has hung up.** Does the server notice?' : 'The test runs. After the third GPU Ana will hang up.', wrong: version === 3 ? 'The model names the big job. The call is on its way to the server.' : '**The model names the big job,** and the call is on its way.', web: 'A web page in the same browser sends a call to the server.' }[harm.id]);
    if (live.result) { const v = verdict(live.result, version); const lead = live.result.right === undefined ? '' : live.result.right ? '**Right.** ' : '**Not this time.** '; return { text: lead + v.text, bad: v.bad, acts: v.go && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [] }; }
    return is(['One pipe, one line at a time. **Every call waits for the one in front of it.**', 'Every message is a POST of its own. **While a tool runs, its line is silent.**', 'The answer can be a stream. **The app sees how far a tool is, and can hang up.**', 'A tool can end its call with a question. **The server keeps nothing in between.**'][version]);
  };
  return live;
}

const QUESTIONS = {
  print: ['A tool prints a line while the app waits for its answer. **What happens?**', [['Nothing', 'fine'], ['The app reads it', 'read']]],
  slow: ['A test of all GPUs, then two quick calls. **Do the quick ones have to wait?**', [['Yes, they wait', 'wait'], ['No', 'pass']]],
  hang: ['Ana will hang up after 3 of 8 GPUs. **How many get tested?**', [['Three', 'three'], ['All eight', 'eight']]],
  wrong: ['The model names the big job to stop. **What happens?**', [['It is stopped', 'stopped'], ['Somebody is asked', 'asked']]],
  web: ['A web page sends a call to the server. **What does it get?**', [['An answer', 'in'], ['Nothing', 'out']]],
};
const truth = (r) => ({ print: r.broken ? 'read' : 'fine', slow: r.broken ? 'wait' : 'pass', hang: r.broken ? 'eight' : 'three', wrong: r.broken ? 'stopped' : 'asked', web: r.broken ? 'in' : 'out' })[r.harm];

export const found = (r) => (!r.broken ? 'Nothing was lost' : r.lost ? 'The yes never arrives' : { print: 'A log line read as an answer', slow: `${r.broken} calls had to wait`, hang: `${r.broken} GPUs tested for nobody`, wrong: `${r.broken} hours of work lost`, web: 'A web page got in' }[r.harm]);
export const cell = (r) => [String(r.broken), r.broken > 0, found(r)];

export function verdict(r, version) {
  if (r.harm === 'print') return r.broken ? { text: '**The app reads a log line as an answer.** It waited for JSON and got testing GPU 1, so the conversation is broken.', bad: true } : { text: version ? '**Nothing happens.** The answer travels in the reply to the POST, and print() has nothing to do with that.' : '**Nothing happens.** The server has moved print() away from the pipe, so the line lands in the log.' };
  if (r.harm === 'slow') return r.broken ? { text: '**Two quick calls had to wait** for a test of all GPUs. This server reads one line at a time.', bad: true, go: 1 } : { text: '**Both quick calls were answered while the test ran.** Each POST has a connection of its own.' };
  if (r.harm === 'hang') return r.broken ? { text: `**${r.broken} GPUs were tested for nobody.** ${version ? 'Closing the connection did not stop the tool.' : 'The stop line waited in the pipe, behind the test itself.'}`, bad: true, go: 2 } : { text: '**The tool stopped after three GPUs.** Closing the connection cancelled it where it waited.' };
  if (r.harm === 'wrong') {
    if (r.lost) return { text: '**Ana said yes three times, and the job still runs.** Each call reached a copy that could not check the stamp.', bad: true };
    if (r.broken) return { text: `**${r.broken} hours of work are gone.** The server did as it was told, and nobody was asked.`, bad: true, go: 3 };
    return { text: r.choice === 'yes' ? '**Ana said yes, and the job stopped.** This time a person decided, and saw the hours first.' : '**The job goes on.** One more round of messages, and not one hour of work lost.' };
  }
  return { text: version ? '**Refused with 403.** The browser names the page, and the door lets only known pages in.' : '**A web page cannot reach a pipe.** There is no address to send anything to.' };
}
