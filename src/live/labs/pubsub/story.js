/* The four episodes, one for each version. The broker is real (broker.js): where a goal goes, what each reader shows
   and the answer of every question are asked from it, not written down. */
import { createWorld } from './broker.js';
import { facts, picture } from './picture.js';

function episode(version, full = 'drop') {
  const w = createWorld({ version, full }), steps = [], [app, paper, bar] = w.readers;
  const step = (say, at, extra = {}) => { const { ask, sound = 'step', key = false, ...more } = extra, f = facts(w, more); steps.push({ say, at, view: (room) => picture(f, room), ask, sound, key }); };
  const event = (kind) => w.events.some((e) => e[0] === kind);
  const until = (test) => { if (!w.until(test)) throw new Error('the story waits for something that does not happen'); };
  return { w, app, paper, bar, steps, step, until, event };
}
const BLUE = 0, ORANGE = 1, GREEN = 2;

function v0() {
  const { w, app, paper, bar, steps, step, until } = episode(0);
  w.goal(BLUE); step('**Goal in the blue match.** Three readers want the new score: an app, a newspaper and a bar.', ['v0-publish', 'func (b *CallBroker) Publish('], { goal: BLUE, sound: 'hit' });
  w.step(.1); step('The sender takes the goal to the app, and **waits until the app is done.**', ['v0-publish', 'sub.handle(m.copy())', 'sub.handle(m.copy())'], { key: true, sound: 'soft' });
  until(() => paper.hands); step('The app shows 1:0. Now the newspaper gets it, and it needs 3 seconds.', ['v0-publish', 'for _, sub := range', 'for _, sub := range']);
  w.goal(ORANGE); w.run(.5); w.goal(GREEN); step('Two more goals fall. The sender is still busy, so **they wait in the pipe.**', ['v0-publish', 'sub.handle(m.copy())', 'sub.handle'], { sound: 'no' });
  until(() => bar.hands); step('The newspaper is done at last. Only now does the sender go to the bar.', ['v0-publish', 'sub.handle(m.copy())', 'sub.handle']);
  until(() => bar.shows[BLUE].n === 1); const late = Math.round(w.t - w.times[BLUE][0]);
  step(`The bar shows 1:0 **${late} seconds after the goal**. It is quick, but it stood behind the newspaper.`, ['v0-publish', 'for _, sub := range', 'for _, sub := range'], { key: true, sound: 'soft', ask: { text: 'The bar needs only 1 second to write a score. **How long after the goal does it show 1:0?**', options: [['1 second', 1], ['3 seconds', 3], ['5 seconds', 5]], truth: late } });
  w.goal(BLUE); w.run(2.5); w.goal(ORANGE); w.run(2.2); step('Every goal walks the same way, one reader after the other. The line in the pipe gets longer.', ['v0-publish', 'if sub.wants(m) {'], { sound: 'soft' });
  until(() => paper.hands); w.crash(paper, 1000); w.goal(GREEN); w.run(3); w.goal(BLUE); w.run(6);
  step('Then the newspaper hangs. The sender waits for it, and **the bar hears nothing at all.**', ['v0-publish', 'sub.handle(m.copy())', 'sub.handle(m.copy())'], { key: true, sound: 'off', jolt: .6 });
  return { steps, end: { bad: true, say: '<b>The slowest reader sets the speed of all of them.</b> One that hangs stops the sender.', go: 'Next: v1, a tube for each' } };
}

function v1() {
  const { w, app, paper, bar, steps, step, until, event } = episode(1);
  w.goal(BLUE); step('The same goal. But now every reader has **a tube of its own**, with room for 4 goals.', ['v1-publish', 'for _, tube := range'], { goal: BLUE, sound: 'hit' });
  w.step(.1); step('The sender puts a copy into every tube and goes on. **It waits for nobody.**', ['v1-publish', 'tube.put(m.copy())', 'tube.put(m.copy())'], { key: true, sound: 'soft' });
  until(() => bar.shows[BLUE].n === 1); step('After one second the app and the bar show 1:0. The newspaper is still reading.', ['v1-publish', 'return m.ID'], { sound: 'yes' });
  const more = [ORANGE, GREEN, BLUE, ORANGE]; for (const m of more) { w.goal(m); w.run(.3); }
  step('Goals fall faster than the newspaper reads. Its tube fills up: **4 goals wait in it.**', ['v1-publish', 'tube.put(m.copy())', 'tube.put'], { sound: 'soft' });
  const lost = w.lost; w.goal(GREEN); w.step(.1); const fate = w.lost > lost ? 'lost' : w.sender?.waits ? 'wait' : 'kept';
  step('It bounces off and lies on the floor. The newspaper **will never hear** of this goal.', ['v1-put', 't.dropped.Add(1)', 't.dropped.Add(1)'], { key: true, sound: 'off', ask: { text: 'The tube of the newspaper is full, and green scores again. **What happens to that goal?**', options: [['It waits until there is room', 'wait'], ['The newspaper loses it', 'lost'], ['The tube grows', 'kept']], truth: fate } });
  until(() => app.shows[GREEN].n === 2); w.run(1.5); step('The app and the bar are up to date. The newspaper shows a green score **that is not true.**', ['v1-put', 'default:'], { sound: 'no' });
  w.broker.full = 'block'; w.run(3); for (let i = 0; paper.box.items.length < 4 && i < 9; i++) { w.goal(i % 3); w.run(.2); }
  w.goal(BLUE); w.run(.1); step('The other choice: **the sender waits** until the tube has room. Nothing falls on the floor.', ['v1-put', 'case t.in <- m:', 'case t.in <- m:'], { key: true, sound: 'soft' });
  w.goal(ORANGE); w.run(1); w.goal(GREEN); w.run(1.2); step('But now the goals behind stand still, and the bar waits for the newspaper again.', ['v1-put', 'case t.in <- m:'], { sound: 'no' });
  until(() => paper.hands && w.t - paper.hands.since > 1); const held = `c:paper:${paper.hands.m.id}`; w.crash(paper, 5); w.run(.2);
  step('And what has left a tube is gone. The newspaper crashes with a goal, and **nobody has it any more.**', ['v1-put', 'case t.in <- m:'], { key: true, sound: 'off', jolt: .6, crash: [held], ask: { text: 'The newspaper crashes while it reads a goal. **Who still has this goal for it?**', options: [['Its tube', 'tube'], ['The sender', 'sender'], ['Nobody', 'nobody']], truth: event('lost') && !paper.box.items.some((x) => x.id === w.events.filter((e) => e[0] === 'lost').at(-1)[2].id) ? 'nobody' : 'tube' } });
  return { steps, end: { bad: true, say: '<b>A tube has an end, and what leaves it is gone.</b> A goal that failed never comes back.', go: 'Next: v2, keep it until done' } };
}

function v2() {
  const { w, app, paper, bar, steps, step, until, event } = episode(2);
  w.goal(ORANGE); step('Now a goal stays **until the work on it is done.** Here comes 1:0 in the orange match.', ['v2-pull', 'm := in.pick(in.open, now)'], { goal: ORANGE, sound: 'hit' });
  w.step(.1); step('Each reader takes its copy. Its place stays taken, shown by a dotted ring.', ['v2-pull', 'm.due = now.Add(answerTime)', 'now.Add(answerTime)'], { key: true, sound: 'soft' });
  until(() => paper.shows[ORANGE].n === 1); step('The work is done, and the reader says so. **Only now** the goal is gone.', ['v2-ack', 'in.remove(it)', 'in.remove(it)'], { sound: 'yes' });
  paper.failNext = 1; w.goal(BLUE); w.step(.1); w.goal(BLUE); w.run(.3); step('Blue scores twice. The newspaper works on 1:0, and 2:0 waits behind it.', ['v2-first', 'for _, m := range open {'], { goal: BLUE, sound: 'soft' });
  until(() => w.events.some((e) => e[0] === 'retry')); step('The server of the newspaper says no. **1:0 steps aside** for 1 second, and 2:0 goes ahead.', ['v2-retry', 'it.due = in.clock.Now().Add(pause)', 'Add(pause)'], { key: true, sound: 'no' });
  until(() => paper.shows[BLUE].n === 2); step('2:0 is done, and the newspaper shows it. 1:0 has waited its second and is next.', ['v2-first', 'return m'], { sound: 'soft' });
  until(() => event('back')); step(`Now 1:0 is done too. The newspaper shows **${paper.shows[BLUE].score}**: the score went back in time.`, ['v2-first', 'if !m.due.After(now) {', 'm.due.After(now)'], { key: true, sound: 'off', jolt: .5, ask: { text: '2:0 has passed the failed 1:0. **What does the newspaper show when both are done?**', options: [['2:0, the newest', '2:0'], ['1:0, the old one', '1:0'], ['Nothing', '']], truth: paper.shows[BLUE].score } });
  w.goal(GREEN, { bad: true }); until(() => w.events.filter((e) => e[0] === 'retry').length === 2); step('A green goal has a name that the newspaper cannot read. It fails **every time.**', ['v2-retry', 'pause := pauses[it.Try-1]', 'pauses[it.Try-1]'], { sound: 'no' });
  until(() => w.events.filter((e) => e[0] === 'retry').length === 4); step('It waits 1 second, then 2, then 4. Each wait is one step further out.', ['v2-retry', 'pause := pauses[it.Try-1]', 'pauses[it.Try-1]'], { sound: 'no' });
  until(() => event('dead')); step('After the fourth try it goes to the **dead letters**. A person can look at it there.', ['v2-retry', 'in.bury(it)', 'in.bury(it)'], { key: true, sound: 'hit' });
  w.goal(ORANGE); w.run(1.5); w.crash(paper, 4); step('The newspaper crashes while it reads. It says nothing, neither done nor failed.', ['v2-pull', 'm.due = now.Add(answerTime)', 'answerTime'], { sound: 'off', jolt: .6 });
  const mine = () => paper.hands?.m.match === ORANGE && paper.hands.m.n === 2; const gone = w.t; until(mine); const after = Math.round(paper.hands.m.due - w.t);
  step(`After ${after} seconds the same goal comes again. **Nothing is lost**, although nobody said a word.`, ['v2-pull', 'm.due = now.Add(answerTime)', 'm.due'], { key: true, sound: 'yes' });
  return { steps, end: { bad: true, say: '<b>Nothing is lost now, but the order is.</b> A score can go back in time.', go: 'Next: v3, a lane for each match' } };
}

function v3() {
  const { w, app, paper, bar, steps, step, until, event } = episode(3);
  w.goal(BLUE); w.goal(BLUE); w.goal(ORANGE); step('Now every match has **a lane of its own**. Blue scores twice, and orange once.', ['v3-pick', 'for _, m := range open {'], { goal: BLUE, sound: 'hit' });
  paper.failNext = 1; w.step(.1); step('Each reader takes one goal. **2:0 stays behind 1:0** in the blue lane.', ['v3-pick', 'busy[m.Key] = true', 'busy[m.Key]'], { key: true, sound: 'soft' });
  until(() => w.events.some((e) => e[0] === 'retry')); const next = paper.hands ? paper.hands.m.match : -1;
  step('Orange. The blue lane stands still until 1:0 has had its turn, and **only that lane.**', ['v3-pick', 'continue'], { key: true, sound: 'no', ask: { text: 'The newspaper failed on blue 1:0, and 2:0 is right behind it. **Which goal does it take next?**', options: [['Blue 2:0', BLUE], ['Orange 1:0', ORANGE], ['Nothing, it waits', -1]], truth: next } });
  until(() => paper.hands?.m.match === BLUE); step('Orange is done, the second is up, and the newspaper takes 1:0 again.', ['v3-pick', 'return m'], { sound: 'soft' });
  until(() => paper.shows[BLUE].n === 2); step('**1:0, then 2:0.** The newspaper never goes back in time.', ['v2-ack', 'in.remove(it)', 'in.remove(it)'], { key: true, sound: 'yes' });
  w.goal(GREEN, { bad: true }); w.goal(GREEN); until(() => w.events.filter((e) => e[0] === 'retry').length >= 2); w.goal(BLUE); w.goal(ORANGE); w.run(.3);
  step('A green goal that cannot be read holds the green lane. The other lanes run on.', ['v3-pick', 'if busy[m.Key] {', 'busy[m.Key]'], { sound: 'no' });
  until(() => event('dead')); w.run(.3); step('After four tries it goes to the dead letters, and the green lane goes on without it.', ['v2-retry', 'in.bury(it)', 'in.bury(it)'], { key: true, sound: 'hit' });
  until(() => paper.shows[GREEN].n === 2 && !paper.box.items.length); w.goal(BLUE); w.run(1.5); w.crash(paper, 4); w.run(.3);
  step('A crashed reader says nothing. After 10 seconds its goal comes again, still first in its lane.', ['v2-pull', 'm.due = now.Add(answerTime)', 'answerTime'], { sound: 'off', jolt: .6 });
  until(() => paper.shows[BLUE].n === 4); step('It is done, later than the others. But it is done, **and in its order.**', ['v2-ack', 'in.stats.Delivered++'], { sound: 'yes' });
  return { steps, end: { say: '<b>Same match, same order, and nothing lost.</b> Now try to break it.', go: null } };
}

export const stories = [v0, v1, v2, v3];
