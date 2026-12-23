/* The four episodes, step by step. Everything that happens comes out of the small cron system in cron.js, so nothing here is
   made up. A node can stop in the middle of its work (`slow`), so an episode can show what happens in between. */
import { createCron } from './cron.js';
import { day, scene } from './picture.js';

const MONDAY = Date.UTC(2026, 0, 5) / 1000, on = (d, h, m = 0, s = 0) => MONDAY + d * 86400 + h * 3600 + m * 60 + s, MON = on(0, 9), TUE = on(1, 9), WED = on(2, 9), THU = on(3, 9), FRI = on(4, 9), ROW = [MON, TUE, WED, THU, FRI];
const START = on(0, 8, 59, 40), LIST = ['0', '9', '*', '*', '*'].join('\u2002'), plain = (text) => [text, 'plain'], bad = (text) => [text, 'bad'];

function episode(version) {
  const c = createCron({ version, start: START }), steps = [], name = (t) => `${day(t).slice(0, 3)} 9:00`;
  const step = (say, at, { sound = 'step', key, ask, ...x } = {}) => steps.push({ say, at, sound, key, ask, view: scene(c, { row: ROW, name, ...x }) });
  /* a node stops with the letter in its hand. With `look` in the picture it is not frozen: we only look closer */
  const slow = (i, until) => { c.trap(i, 'hand'); c.until(until); };
  /* Monday was fine. On Tuesday, node 1 dies five seconds before nine */
  const tuesday = () => { c.until(MON + 2); c.skip(TUE - 5); c.kill(0); };
  return { c, steps, step, slow, tuesday };
}

/* v0: one machine is not enough, and three are too many */
function v0() {
  const { c, steps, step } = episode(0); for (const i of [1, 2]) c.kill(i); const one = { count: 1, sub: LIST }, all = { sub: LIST };
  step('Ana wants one report, every morning at nine.', null, { ...one, ana: plain('One report, please') });
  c.until(MON - 8); step(`For cron, that is one line: ${LIST} means minute 0, hour 9, every day.`, ['v0', 'for _, job := range n.Jobs {', 'n.Jobs'], { ...one, sound: 'soft', focus: 'n0' });
  c.until(MON - 1); step('The machine looks at the clock once every second. **Is it nine?** Not yet.', ['v0', 'job.When.Matches(now)', 'Matches(now)'], { ...one, sound: 'soft' });
  c.until(MON); step('Nine o\'clock. **The report goes out.**', ['v0', 'n.send(job, now, "")', 'n.send(job, now, "")'], { ...one, sound: 'hit', key: true, ana: plain('Thank you') });
  c.until(MON + 5); c.kill(0); step('A few seconds later, the machine dies. That happens.', null, { ...one, sound: 'off' });
  c.skip(TUE + 4); step('Tuesday, nine o\'clock. **Nobody is there to send the report.**', null, { ...one, sound: 'no', key: true, ana: bad('Where is it?') });
  c.skip(on(1, 14, 30)); for (const i of [0, 1, 2]) c.begin(i); step('So now there are three machines, with the same clock and the same line.', ['v0', 'for _, job := range n.Jobs {', 'n.Jobs'], { ...all, key: true });
  c.skip(WED - 2); step('Wednesday, two seconds to nine. All three look at the clock.', ['v0', 'job.When.Matches(now)', 'Matches(now)'], { ...all, sound: 'soft' });
  c.until(WED); step('All three see nine o\'clock, and **all three send the report.**', ['v0', 'n.send(job, now, "")', 'n.send(job, now, "")'], { ...all, sound: 'no', key: true, ask: { text: 'Three machines, one line. **How many reports does Ana get?**', options: [['One', 1], ['Two', 2], ['Three', 3]], truth: c.letters(WED).length } });
  c.until(WED + 6); step('Three times the same report. No machine knows what the others do.', null, { ...all, sound: 'soft', hurt: WED, ana: bad('Three times?') });
  return { steps, end: { say: '<b>One machine can die, and three send three reports.</b> They have to agree who does the work.', go: 'Next: v1, only one works', bad: true } };
}

/* v1: a lease. It keeps the others away, also when its owner is dead */
function v1() {
  const { c, steps, step } = episode(1), from = (i, k, more) => ({ k: k + i, from: 'store', to: `n${i}`, ms: 640, ...more }), to = (i, k, more) => ({ k: k + i, from: `n${i}`, to: 'store', ms: 640, ...more });
  const tuesday = () => { const e = episode(1); e.tuesday(); e.c.until(TUE + 40); const [l] = e.c.letters(TUE); return !l ? 'nobody' : l.at === TUE ? 'nine' : 'late'; };
  step('The same three machines. New: **a store** that all of them can reach.', null, { focus: 'store' });
  step('Every second, each of them asks the store: **can I have the lease?**', ['v1', 'if !n.Store.Hold(n.Name) {', 'n.Store.Hold(n.Name)'], { sends: [0, 1, 2].map((i) => to(i, 'a', { wait: i * 90 })) });
  c.step(); step('Node 1 was first. **The lease is its own, for 15 seconds.** On the clock, it is a slice of time.', ['lease', 's.Leases[name] = Lease{', 'Until: now.Add(hold)'], { key: true, sends: [from(0, 'b', { tone: 'back', text: 'yes' })] });
  step('The others hear no, and do nothing.', ['v1', 'return', 'return'], { sound: 'soft', sends: [1, 2].map((i) => from(i, 'b', { tone: 'fail', text: 'no', wait: i * 90 })) });
  c.until(MON - 3); step('Node 1 asks again every second. So its 15 seconds never run out.', ['v1', 'if !n.Store.Hold(n.Name) {', 'n.Store.Hold(n.Name)'], { sound: 'soft', sends: [to(0, 'c')] });
  c.until(MON); step('Monday, nine o\'clock. One node works, and **one report goes out.**', ['v1', 'n.send(job, now, "")', 'n.send(job, now, "")'], { sound: 'yes', key: true, ana: plain('Thank you') });
  c.skip(TUE - 5); step('Tuesday, five seconds to nine. Node 1 has the lease until 9:00:10.', ['v1', 'if !n.Store.Hold(n.Name) {', 'n.Store.Hold(n.Name)'], { sound: 'soft' });
  c.kill(0); step('**Then it dies.** But its lease is a note in the store, and it stays there.', null, { sound: 'off', key: true });
  c.until(TUE + 3); step('**Nobody.** At nine, the lease still belongs to a dead machine. The others hear no.', ['v1', 'return', 'return'], { sound: 'no', key: true, ask: { text: 'Node 1 is dead, and it is five seconds to nine. **Who sends the report?**', options: [['Node 2, at nine', 'nine'], ['Node 2, a bit late', 'late'], ['Nobody', 'nobody']], truth: tuesday() } });
  c.until(TUE + 10); step('At 9:00:10 the lease is over. Now node 2 gets it.', ['lease', 's.Leases[name] = Lease{', 'Holder: holder'], { sends: [from(1, 'd', { tone: 'back', text: 'yes' })] });
  c.until(TUE + 13); step('But it is not nine any more. **Node 2 has nothing to do.**', ['v1', 'if job.When.Matches(now) {', 'Matches(now)'], { sound: 'soft', focus: 'n1', ana: bad('No report?') });
  return { steps, end: { say: '<b>Tuesday has no report.</b> The next node has to find out what is missing.', go: 'Next: v2, write it down', bad: true } };
}

/* v2: a note of what is done. Nothing is lost, but something can come twice */
function v2() {
  const { c, steps, step, slow } = episode(2); c.until(MON + 2);
  step('New: a second note in the store. **It says which report was the last one that is done.**', ['v2', 'n.Store.Done(job.Name, tick)', 'n.Store.Done(job.Name, tick)'], { focus: 'done' });
  c.skip(TUE - 5); step('Tuesday again, five seconds to nine.', ['v2', 'for n.Store.Hold(n.Name) {', 'n.Store.Hold(n.Name)'], { sound: 'soft' });
  c.kill(0); step('Node 1 dies, as before. Its lease runs until 9:00:10.', null, { sound: 'off', key: true });
  c.until(TUE + 4); step('Nine o\'clock goes by, and nobody works.', ['v2', 'for n.Store.Hold(n.Name) {', 'n.Store.Hold(n.Name)'], { sound: 'soft' });
  slow(1, TUE + 10); step('Node 2 gets the lease. It does not ask: is it nine? It asks: **what was done last?**', ['v2', 'last := n.Store.Last(job.Name)', 'n.Store.Last(job.Name)'], { look: 1, hide: 1, focus: 'done', sends: [{ k: 'e1', from: 'store', to: 'n1', tone: 'back', text: 'Monday', ms: 760 }] });
  step('Monday. After that comes Tuesday, nine o\'clock. **That one is due.**', ['due', 'if job.When.Matches(t) {', 'Matches(t)'], { look: 1, key: true, focus: TUE });
  c.wake(1, 'out'); step('The report goes out. **Ten seconds late, but it is there.**', ['v2', 'if !found || !n.send(job, tick, "") {', 'n.send(job, tick, "")'], { look: 1, sound: 'yes', ana: plain('Better late') });
  c.wake(1); step('Then the note moves on: Tuesday is done.', ['v2', 'n.Store.Done(job.Name, tick)', 'n.Store.Done(job.Name, tick)'], { key: true, focus: 'done' });
  c.skip(WED - 3); step('Wednesday, three seconds to nine. Node 1 is still broken.', ['v2', 'for n.Store.Hold(n.Name) {', 'n.Store.Hold(n.Name)'], { sound: 'soft' });
  slow(1, WED); step('Nine. Node 2 has the report in its hand, **and freezes.** Real machines do that, too.', ['v2', 'if !found || !n.send(job, tick, "") {', 'n.send(job, tick, "")'], { sound: 'off', key: true });
  slow(2, WED + 15); step('Its lease runs out, and node 3 gets it. The note still says Tuesday.', ['v2', 'last := n.Store.Last(job.Name)', 'n.Store.Last(job.Name)'], { look: 2, hide: 2, focus: 'done', sends: [{ k: 'e2', from: 'store', to: 'n2', tone: 'back', text: 'Tuesday', ms: 760 }] });
  c.wake(2); step('So node 3 sends the report for Wednesday, and writes it down.', ['v2', 'n.Store.Done(job.Name, tick)', 'n.Store.Done(job.Name, tick)'], { sound: 'hit' });
  c.until(WED + 21); c.wake(1);
  step('It goes on where it stopped, and sends. **It can\'t know that it slept.**', ['v2', 'if !found || !n.send(job, tick, "") {', 'n.send(job, tick, "")'], { sound: 'no', key: true, hurt: WED, ana: bad('Twice?'), ask: { text: 'Node 2 wakes up, with the report in its hand. **What does it do?**', options: [['It asks the store again', 'ask'], ['It sends the report', 'send'], ['It throws it away', 'drop']], truth: c.letters(WED).length > 1 ? 'send' : c.nodes[1].hand ? 'ask' : 'drop' } });
  return { steps, end: { say: '<b>No report is lost any more, but one came twice.</b> The second letter has to do no harm.', go: 'Next: v3, a key for each', bad: true } };
}

/* v3: the work can still happen twice. A key makes the second time harmless */
function v3() {
  const { c, steps, step, slow, tuesday } = episode(3), known = [];
  tuesday(); c.until(TUE + 12); c.skip(WED - 3); slow(1, WED);
  step('New: every report gets a key. **It says which report this is:** Wednesday, nine o\'clock.', ['key', 'return job.Name', 'tick.UTC().Format(time.RFC3339)'], { look: 1, shows: 1 });
  step('Then node 2 freezes again, with the report in its hand.', ['v3', 'if !found || !n.send(', 'n.send(job, tick, key(job, tick))'], { sound: 'off', key: true });
  slow(2, WED + 15); step('Node 3 takes over. It is the same report, so **it gets the same key.**', ['v3', 'if !found || !n.send(', 'key(job, tick)'], { look: 2, key: true, shows: 2 });
  c.wake(2); known.push(c.letters(WED)[0].id); step('The mailbox takes the letter, and remembers its key.', ['inbox', 'b.known[mail.Key] = true', 'b.known[mail.Key]'], { sound: 'hit', known });
  c.until(WED + 21); const second = { ...c.nodes[1].hand }; c.wake(1);
  step('Node 2 wakes up. It goes on where it stopped, and **sends its letter too.**', ['v3', 'if !found || !n.send(', 'n.send(job, tick, key(job, tick))'], { known, air: second });
  step('**One.** The mailbox knows this key, and throws the second letter away.', ['inbox', 'if mail.Key != "" && b.known[mail.Key] {', 'b.known[mail.Key]'], { sound: 'yes', key: true, known, crash: [`L${second.id}`], ana: plain('Thank you'), ask: { text: 'Two letters, with the same key. **How many reports does Ana find?**', options: [['None', 0], ['One', 1], ['Two', 2]], truth: c.letters(WED).length } });
  c.skip(THU - 60); step('Thursday, one minute to nine.', null, { sound: 'soft', known });
  for (const i of [1, 2]) c.kill(i); step('**All of them go dark.** There is nobody left to send the report.', null, { sound: 'off', known });
  c.skip(THU + 1200); c.begin(0); slow(0, THU + 1201); step('Twenty past nine. Node 1 is back, and asks what was done last.', ['v3', 'last := n.Store.Last(job.Name)', 'n.Store.Last(job.Name)'], { look: 0, hide: 0, focus: 'done', known });
  c.wake(0); step('Wednesday. So it sends the report for Thursday, **twenty minutes late.**', ['v3', 'tick, found := job.due(last, now)', 'job.due(last, now)'], { sound: 'yes', key: true, known, ana: plain('Better late') });
  for (const i of [1, 2]) c.begin(i); c.skip(FRI - 3); c.until(FRI); step('Friday. Five mornings, five reports. **The work can happen twice. Ana never sees it.**', ['v3', 'n.Store.Done(job.Name, tick)', 'n.Store.Done(job.Name, tick)'], { sound: 'hit', known });
  return { steps, end: { say: '<b>Do it at least once, and give it a key.</b> That is what people mean by "exactly once". Now try to break it.', go: null } };
}

export const stories = [v0, v1, v2, v3];
