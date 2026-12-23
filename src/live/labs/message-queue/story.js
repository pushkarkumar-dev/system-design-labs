/* The four episodes, one for each version. The queue is real (queue.js), and so is its clock: who gets a job, how many
   mails go out and where a job ends is asked, not written down. */
import { createQueue } from './queue.js';
import { picture } from './picture.js';

export const WORK = 10, SLOW = 40, HIDE = 30, TRIES = 3, CREW = ['worker 1', 'worker 2', 'worker 3'];
export const COLORS = { Ana: 1, Ben: 0, Cem: 2, Dia: 3, Eli: 4, Fay: 5 };

/* the state of a queue, its workers and its customers in the words of picture.js */
export const facts = (version, q, workers, people, s) => ({
  version, gone: q.ids - q.list.length, dead: q.dead.map((m) => ({ id: m.id, name: m.body, sub: m.sub, tone: m.tone, bad: m.bad })), people: [...people.values()].map((p) => ({ ...p, mails: [...p.mails] })),
  belt: q.list.map((m) => ({ id: m.id, name: m.body, sub: version === 2 && m.receives ? `try ${m.receives}` : m.sub, tone: m.tone, bad: m.bad, hidden: q.hidden(m), left: q.left(m) })),
  workers: workers.map((w) => ({ k: w.k, name: w.name, off: w.off, tag: w.tag, done: w.job ? Math.min(1, (s - w.since) / w.job.work) : 0, job: w.job && { id: w.job.id, receives: w.job.receives, name: w.job.body, sub: version === 2 ? `try ${w.job.receives}` : w.job.sub, tone: w.job.tone, bad: w.job.bad } })),
});
/* a mail goes out. The second one for the same job is one too many, and an earlier job after a later one is too late */
export function post(people, job, from) {
  const p = people.get(job.who), again = p.mails.some((m) => !m.missing && (m.job === job.id || (job.no && m.no === job.no))), late = !again && !!job.no && p.mails.some((m) => !m.missing && m.no > job.no); if (again || late) p.wrong = true;
  p.mails.push({ k: `${job.id}:${p.sent = (p.sent || 0) + 1}`, job: job.id, no: job.no, text: job.no ? String(job.show ?? job.no) : undefined, extra: again || late, from }); return { again, late, p };
}

function episode(version, names) {
  let s = 0; const q = createQueue({ version, hide: HIDE, tries: TRIES }, () => Math.round(s * 1000)), workers = CREW.map((name, i) => ({ k: `w${i + 1}`, name, job: null, off: false, since: 0 })), people = new Map(names.map((name) => [name, { k: name, name, mails: [], wrong: false, tone: COLORS[name] }])), steps = [];
  const e = { q, workers, people, steps, turn: (x) => { s += x; },
    order(name, o = {}) { return q.send(o.no ? `${name} ${o.no}` : name, { who: name, work: WORK, group: name, tone: version === 3 ? COLORS[name] : undefined, ...o }); },
    take(i) { const [job] = q.take(1), w = workers[i]; if (job) { w.job = job; w.since = s; w.off = false; } return job; },
    /* the mail goes out, and the worker says done. false: too late */
    finish(i) { const w = workers[i], { job } = w; w.job = null; post(people, job, w.k); return q.done(job.receipt); },
    crash(i) { const w = workers[i], { job } = w; w.job = null; w.off = true; return `job:${job.id}:${job.receives}:${w.k}`; }, repair(i) { workers[i].off = false; },
    step(say, at, extra = {}) { const { ask, sound = 'step', key = false, ...rest } = extra, f = { ...facts(version, q, workers, people, s), shop: {}, ...rest }; steps.push({ say, at, view: (room) => picture(f, room), ask, sound, key }); } };
  return e;
}
const done = (from, slot, more = {}) => ({ k: `done:${from}:${slot}`, from, slot, text: 'done', tone: 'good', ms: 460, ...more });

/* how a job of 40 seconds goes on when three workers are there and nobody stops them: [mails, dead letters] */
export function slowJob(version, seconds = 300) {
  let s = 0; const q = createQueue({ version, hide: HIDE, tries: TRIES }, () => Math.round(s * 1000)), work = [null, null, null]; let mails = 0; q.send('Dia', { work: SLOW });
  for (; s <= seconds; s++) for (let i = 0; i < 3; i++) { const w = work[i]; if (w && s >= w.end) { mails++; q.done(w.receipt); work[i] = null; } if (!work[i]) { const [m] = q.take(1); if (m) work[i] = { ...m, end: s + SLOW }; } } return [mails, q.dead.length];
}

function v0() {
  const e = episode(0, ['Ana', 'Ben', 'Cem', 'Dia']), { step, order, take, finish } = e, S = 'v0-send', T = 'v0-receive';
  order('Ana'); order('Ben'); order('Cem'); step('Three orders in your shop. Each one is a job: **somebody has to send a mail.**', [S, 'q.messages = append(', 'append(q.messages, m)'], { shop: { tag: ['three orders', 'plain'], act: .8 } });
  take(0); step('Worker 1 takes the first job. The parcel leaves the belt, so nobody else can take it too.', [T, 'q.messages = q.messages[n:]', 'q.messages[n:]'], { key: true, sound: 'soft' });
  e.turn(WORK); finish(0); step('The mail is out, and Ana has one envelope. That is how it should be.', null, { sound: 'yes' });
  order('Dia'); take(1); take(2); e.turn(5); step('The next two workers take the next two jobs. Each job has one worker, and nobody had to plan that.', [T, 'taken := slices.Clone(', 'q.messages[:n]'], { sound: 'soft' });
  const gone = e.crash(1); e.turn(5); finish(2); take(0); e.turn(WORK); const left = finish(0) && e.people.get('Ben').mails.length;
  const Q = 'Worker 2 crashes with the job of Ben in its hands. **How many mails does Ben get?**'; Object.assign(e.people.get('Ben'), { wrong: true, note: 'no mail' });
  step('None. The belt had given the job away, and worker 2 was the only one who knew of it.', null, { crash: [gone], jolt: .6, sound: 'off', key: true, ask: { text: Q, options: [['One, from another worker', 1], ['None', 0]], truth: left } });
  step('All the others have their mail. Ben waits, and **nobody knows that a job is missing.**', [T, 'return taken'], { sound: 'no' });
  return { steps: e.steps, end: { bad: true, say: '<b>Taken is not done.</b> The queue has to keep a job until somebody says that it is done.', go: 'Next: v1, hide it' } };
}

function v1() {
  const e = episode(1, ['Ana', 'Ben', 'Cem', 'Dia']), { step, order, take, finish, turn } = e, T = 'v1-take', H = 'v1-hand', D = 'v1-delete';
  order('Ana'); order('Ben'); order('Cem'); take(0); step('The same belt. But when worker 1 takes a job now, it stays in its place. **It is only hidden.**', [H, 'm.hiddenUntil = now.Add(q.hide)', 'now.Add(q.hide)'], { key: true });
  turn(3); take(1); take(2); step('A clock runs for 30 seconds. The other workers look past a hidden job and take the next one.', [T, 'if m.hiddenUntil.After(now) {', 'm.hiddenUntil.After(now)'], { sound: 'soft' });
  turn(7); finish(0); step('Worker 1 is done, and says so with the receipt it got. **Only now the job is gone.**', [D, 'q.messages = slices.Delete(', 'slices.Delete(q.messages, i, i+1)'], { sends: [done('w1', 0)], sound: 'yes', key: true });
  turn(3); finish(2); let gone = e.crash(1); step('Cem has his mail. Worker 2 crashes with the job of Ben. Nobody tells the queue about it.', null, { crash: [gone], jolt: .6, sound: 'off' });
  turn(18); step('But the clock of the job runs down, and nobody says done.', [T, 'if m.hiddenUntil.After(now) {', 'm.hiddenUntil.After(now)'], { sound: 'soft' });
  turn(2.5); step('After 30 seconds the job of Ben is back on the belt, as if nothing had happened.', [T, 'if m.hiddenUntil.After(now) {', 'm.hiddenUntil'], { sound: 'hit', key: true });
  take(0); turn(WORK); finish(0); e.repair(1); step('The next worker takes it, and Ben has his mail. A little late, but **nothing is lost.**', [D, 'return true'], { sound: 'yes', sends: [done('w1', 0)] });
  order('Dia', { work: SLOW, sub: '40 s' }); take(0); turn(4); step('Dia has ordered a lot. Her mail takes 40 seconds to write, and the clock runs for 30.', [H, 'm.hiddenUntil = now.Add(q.hide)', 'q.hide']);
  const [mails] = slowJob(1); turn(26); take(1); turn(2);
  step('**It never stops.** After 30 seconds the job is back, and worker 2 begins with it too.', [T, 'taken = append(taken, q.hand(m, now))', 'q.hand(m, now)'], { sound: 'no', key: true, ask: { text: 'The job of Dia takes 40 seconds, and the clock runs for 30. **How many mails does she get?**', options: [['One', 1], ['Two', 2], ['It never stops', 9]], truth: mails } });
  turn(8); if (finish(0)) throw new Error('worker 1 should be too late'); step('Worker 1 is done after 40 seconds. But worker 2 has a newer receipt, so this "done" is too late. **The job stays.**', [H, 'm.Receipt = newID()', 'newID()'], { sends: [done('w1', 0, { lost: true, tone: 'fail' })], sound: 'no' });
  for (let i = 2; e.people.get('Dia').mails.length < mails; i = (i + 1) % 3) { turn(20); take(i); turn(10); finish((i + 2) % 3); }
  step(`The next one begins, and the next one. After five minutes Dia has **${mails} mails**, and the job is still there.`, [D, 'return false'], { sound: 'no', key: true });
  return { steps: e.steps, end: { bad: true, say: '<b>The clock has to be longer than the job.</b> And a job that always fails comes back for ever.', go: 'Next: v2, count the tries' } };
}

function v2() {
  const e = episode(2, ['Zoe', 'Ana', 'Ben', 'Dia', 'Eli', 'Fay']), { step, order, take, finish, turn } = e, H = 'v1-hand', X = 'v2-dead', M = 'v2-more';
  order('Zoe', { sub: 'no address', bad: true }); take(0); turn(4); step('Zoe has forgotten her address. The program that writes the mails crashes on a job like this.', [H, 'm.Receives++', 'm.Receives++']);
  let gone = e.crash(0); turn(27); take(1); turn(3); step('Worker 1 is down. After 30 seconds the job is back, and worker 2 takes it. **That is try 2.**', [H, 'm.Receives++', 'm.Receives++'], { crash: [gone], jolt: .5, sound: 'off', key: true });
  gone = e.crash(1); e.repair(0); turn(28); take(2); turn(3); step('Worker 2 is down as well, and worker 3 begins with try 3. The queue counts how often it hands out a job.', [H, 'm.Receives++', 'm.Receives++'], { crash: [gone], jolt: .5, sound: 'off' });
  gone = e.crash(2); e.repair(1); order('Ana'); order('Ben'); turn(28); step('The third clock has run down too. With v1 this would go on for ever.', [X, 'if m.Receives < q.maxReceives', 'm.hiddenUntil.After(now)'], { crash: [gone], jolt: .5, sound: 'off' });
  take(0); step('Worker 1 asks for a job. This one has had its three tries, so it **drops off the belt**, and worker 1 gets the next one.', [X, 'q.dead.add(m.Message)', 'q.dead.add(m.Message)'], { sound: 'hit', key: true, deadFocus: true });
  take(1); turn(WORK); finish(0); finish(1); e.repair(2); step('The dead letters are a queue too. A person can look at them later, and the others have their mail.', [X, 'return true'], { sound: 'yes' });
  order('Dia', { work: SLOW, sub: '40 s' }); take(0); turn(5); const [mails, dead] = slowJob(2), before = e.steps.length;
  turn(25); take(1); turn(10); finish(0); turn(20); take(2); turn(10); finish(1); turn(20); take(0); turn(10); finish(2);
  step(`With the dead letters, after **${mails} mails**. It worked every time, but every "done" came too late.`, [X, 'if m.Receives < q.maxReceives', 'm.Receives < q.maxReceives'], { sound: 'no', key: true, ask: { text: 'Here is a job of 40 seconds again, with 30 on the clock. It works every time. **Where does it end?**', options: [['Done, after one mail', 'done'], ['With the dead letters', 'dead'], ['It never ends', 'never']], truth: dead ? 'dead' : 'done' } });
  if (e.steps.length !== before + 1 || e.people.get('Dia').mails.length !== mails || e.q.dead.length !== 2) throw new Error('the slow job went another way');
  order('Eli', { work: SLOW, sub: '40 s' }); const job = take(0); turn(25); e.q.more(job.receipt, HIDE); step('A worker can also say that it needs more time. The clock starts again, and nobody else gets the job.', [M, 'q.messages[i].hiddenUntil', 'q.clock.Now().Add(hide)'], { sound: 'ride', key: true, sends: [done('w1', 0, { text: 'more time' })] });
  turn(15); finish(0); step('Done after 40 seconds, and Eli has **one mail**.', ['v1-delete', 'q.messages = slices.Delete(', 'slices.Delete(q.messages, i, i+1)'], { sound: 'yes', sends: [done('w1', 0)] });
  order('Fay', { no: 1, sub: 'order' }); order('Fay', { no: 2, sub: 'cancel' }); take(0); turn(3); step('Fay orders, and a minute later she cancels. Worker 1 has the first job.', [H, 'return m.Message']);
  gone = e.crash(0); take(1); turn(WORK); finish(1); step('Worker 1 crashes. While the first job waits for its clock, worker 2 does the second one.', null, { crash: [gone], jolt: .5, sound: 'off' });
  turn(20); take(2); turn(WORK); finish(2); step('So Fay reads: your order is cancelled. And half a minute later: thank you for your order.', [H, 'return m.Message'], { sound: 'no', key: true });
  return { steps: e.steps, end: { bad: true, say: '<b>Every job comes to an end now.</b> But two jobs of one person can change places.', go: 'Next: v3, one of each colour' } };
}

function v3() {
  const e = episode(3, ['Ana', 'Ben', 'Cem', 'Eli']), { step, order, take, finish, turn } = e, T = 'v3-receive', S = 'v3-send';
  order('Ana', { no: 1, sub: 'order' }); order('Ana', { no: 2, sub: 'cancel' }); order('Ben', { no: 1, sub: 'order' }); order('Ben', { no: 2, sub: 'address' }); order('Cem'); step('Every job has a group now, here the person it is for. **One colour is one group.**', [S, 'id := q.put(', 'Group: o.Group']);
  take(0); take(1); take(2); turn(4); step('Three workers, three colours. While one job of a group is out, **the others of this group wait.**', [T, 'if busy[m.Group] {', 'busy[m.Group]'], { key: true, sound: 'soft' });
  turn(6); finish(2); const [next] = e.q.take(1);
  step('Nothing. The first jobs of Ana and Ben are still out, and their second ones have to wait.', [T, 'continue'], { key: true, sound: 'no', sends: [done('w3', 4)], ask: { text: 'Worker 3 is done and free, and two jobs are on the belt. **Which one does it get?**', options: [['The second one of Ana', 'Ana'], ['The second one of Ben', 'Ben'], ['Nothing', 'none']], truth: next?.who ?? 'none' } });
  const gone = e.crash(0); finish(1); take(1); turn(4); step('Worker 1 crashes with the first job of Ana. Ben goes on: his colour has nothing to do with hers.', [T, 'busy[m.Group] = true', 'busy[m.Group]'], { crash: [gone], jolt: .6, sound: 'off' });
  turn(6); finish(1); turn(11); take(2); turn(WORK); finish(2); take(1); turn(WORK); finish(1); step('After 30 seconds her first job is back, and then comes the second one. **1, then 2.** The order holds.', [T, 'taken = append(taken, q.hand(m, now))', 'q.hand(m, now)'], { sound: 'yes', key: true });
  e.repair(0); order('Eli', { key: 'e-1' }); const twice = order('Eli', { key: 'e-1' }); if (twice) throw new Error('the same key went in twice');
  step('Eli clicks twice, and the shop sends his order twice. But both have the same key, so **the second one bounces off.**', [S, 'if id, known := q.sent[o.Key]; known {', 'known := q.sent[o.Key]'], { key: true, sound: 'hit', shop: { tag: ['same key again', 'plain'], act: .9 }, sends: [{ k: 'bounce', from: 'shop', slot: 1, text: 'Eli', lost: true, tone: 'fail', ms: 800 }] });
  take(0); turn(4); step('The queue remembers a key for five minutes. One click or ten: it is one job.', [S, 'q.forget(now.Add(-remember))', 'now.Add(-remember)'], { sound: 'soft' });
  const job = e.workers[0].job; post(e.people, job, 'w1'); const hole = e.crash(0); turn(2); step('One hole is left. Worker 1 sends the mail, and crashes **before it can say done.**', ['v1-delete', 'func (q *HidingQueue) Delete(', 'receipt string'], { crash: [hole], jolt: .6, sound: 'off' });
  turn(25); take(1); turn(WORK); finish(1); step('So the job comes back, and Eli gets a second mail. The queue cannot know that. Only the worker can.', [T, 'taken = append(taken, q.hand(m, now))', 'q.hand(m, now)'], { sound: 'no', key: true });
  return { steps: e.steps, end: { say: '<b>A queue promises: at least once.</b> Your worker has to be ready for twice. Now try to break it.', go: null } };
}

export const stories = [v0, v1, v2, v3];
