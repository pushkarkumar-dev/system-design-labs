/* The four episodes of the page, one for each version. The machines are real (vm.js): every note, every value and every
   answer comes out of them. Here is only which program runs, and where the film stops for a sentence. */
import { JUMPS, PROGRAMS, createVm, text } from './vm.js';
import { desk, snap } from './desk.js';

const FRAME = 26, LONG = 6200;           // the shortest picture of a film, and how long a long film may take, in ms
function episode(version) {
  const steps = []; let vm = null; const load = (program, first = 0) => { vm = createVm({ version, program }); for (let i = 0; i < first; i++) vm.step(); };
  /* lets the machine run for n instructions or until something is true, and films it: slowly first, then faster and faster */
  function run(until, pace) {
    const shots = [], N = typeof until === 'number' ? until : Infinity; let n = 0, all = 0; if (N === Infinity) { const m = createVm({ version, program: vm.program }); while (m.steps < vm.steps && m.step()); while (!until(m) && m.step()) all++; } else all = N;
    const quicker = all > 14 ? .9 : 1, first = pace ?? (all < 3 ? 520 : all < 9 ? 380 : all < 15 ? 300 : 260), least = all > 14 ? Math.max(0, LONG - first / (1 - quicker)) / all : 0; let sum = 0;
    while (n < N && !(N === Infinity && until(vm))) {
      /* before a jump the head stands on its own line for a moment, so that the eye sees where it comes from */
      const slow = Math.max(least, first * quicker ** n), way = JUMPS.has(vm.ops[vm.at]?.what) && slow > 150; if (way) shots.push([{ ...snap(vm), line: vm.at, into: {}, took: null, fell: null, ran: null }, slow * .7]); const on = vm.step(); n++; sum += slow; if (sum >= FRAME || !on) { shots.push([snap(vm), sum]); sum = 0; } if (!on) break;
    }
    return shots;
  }
  function step(say, at, { film = 0, pace, ask, sound = 'step', key = false, ...more } = {}) {
    const shots = film ? run(film, pace) : [], last = snap(vm), view = desk(last, { ms: shots.at(-1)?.[1] || 420, ...more }); if (shots.length > 1) view.film = shots.slice(0, -1).map(([s, ms]) => [desk(s, { quick: ms < 330, ms }), ms]); const s = { say, at, view, ask, sound, key }; steps.push(s); return s;
  }
  return { steps, load, step, get vm() { return vm; } };
}
const calls = (n) => (vm) => vm.calls >= n, end = () => false, answer = (vm) => text(vm.result());

function v0() {
  const e = episode(0), { step, load, steps } = e; load(PROGRAMS.plusDouble());
  step('You see at once what 100 + double(5) is. A machine needs tiny orders, one after the other.', null, { sound: 'soft' });
  step('push lays a number on the pile. First the 100, then the 5.', ['v0-step', 'Push(n)', 'push(Number(n))'], { film: 2 });
  step('call jumps to line 5. A note stays behind: where to go on, and where the values of this call start.', ['v0-call', 'self.note = Some(Frame {', 'Frame'], { film: 1, key: true });
  step('double finds its 5 on the pile. load puts a copy on top, and then a second one.', ['v0-load', 'let value', 'clone()'], { film: 2 });
  step('add takes the two on top, and puts their sum back.', ['v0-step', 'Add =>', 'wrapping_add'], { film: 1 });
  step('return keeps the result, and throws the rest of the call away. The note leads back to line 3.', ['v0-return', 'self.at = note.back;', 'note.back'], { film: 1, sound: 'ride', key: true });
  step('add finds 100 and 10. The answer is 110, and nothing in between ever needed a name.', ['v0-step', 'Add =>', 'wrapping_add'], { film: 2, answer: 'right', sound: 'yes' });
  load(PROGRAMS.factorial(3)); step('Now a function that calls itself. factorial(3) is 3 times factorial(2), and so on down to 0.', ['v0-step', 'Call(line, args)', 'self.call(line, args)'], { film: 2, pace: 620 });
  step('factorial(3) calls factorial(2). There is one clip, so the new note pushes the old one off.', ['v0-call', 'self.note = Some(Frame {', 'Some'], { film: calls(2), sound: 'off', key: true });
  step('Twice more. Four calls are open now, and three notes lie on the floor.', ['v0-call', 'self.note = Some(Frame {', 'Some'], { film: calls(4), pace: 210, sound: 'off' });
  /* how many returns find a note? The machine tells */
  let back = 0; const m = createVm({ version: 0, program: PROGRAMS.factorial(3) }); for (let on = true; on;) { const op = m.ops[m.at].what; on = m.step(); if (on && op === 'return') back++; }
  step('One. The last call reads the only note that is left, goes on in line 10, and multiplies.', ['v0-return', 'let note', 'self.note.take()'], { film: (vm) => vm.ops[vm.line].what === 'mul', ask: { text: 'Four calls want to go back, and there is one note. **How many of them find the way?**', options: [['None', 0], ['One', 1], ['All four', 4]], truth: back }, sound: 'ride' });
  step('Then comes return once more, and the clip is empty. The machine has no idea where to go on.', ['v0-return', 'let note', 'NoWayBack'], { film: 1, sound: 'no', key: true });
  return { steps, end: { say: '<b>One note is not enough.</b> A function that calls another one never finds its own way back.', go: 'Next: v1, a note for every call', bad: true } };
}
function v1() {
  const e = episode(1), { step, load, steps } = e; load(PROGRAMS.factorial(3));
  step('The same program. But now there is a spike, and a new note goes on top of the old ones.', null, { sound: 'soft' });
  step('factorial(3) is called. Its note says: go on in line 2. That is where the program ends.', ['v1-call', 'self.frames.push(Frame {', 'push'], { film: 2 });
  step('It needs factorial(2) first. The 3 waits on the pile, and a second note goes on the spike.', ['v1-call', 'self.frames.push(Frame {', 'push'], { film: calls(2), key: true });
  step('Deeper and deeper, until n is 0. Every note has a cord to the values of its own call.', ['v1-call', 'base: self', 'base'], { film: calls(4), pace: 210 });
  step('factorial(0) is 1. return takes the top note off the spike, and goes where it leads.', ['v1-return', 'let frame', 'self.frames.pop()'], { film: (vm) => vm.ops[vm.line].what === 'return', key: true, sound: 'ride' });
  step('1 times 1, times 2, times 3. Every call finds its own note, and the answer is 6.', ['v1-return', 'self.at = frame.back;', 'frame.back'], { film: end, answer: 'right', sound: 'yes' });
  load(PROGRAMS.counter()); step('Now a function that counts how often it is called. For that it takes a variable along: count.', null, { film: 2, pace: 620 });
  step('take puts a copy of count into the pocket of next.', ['v1-capture', 'let copy', 'clone()'], { film: 1, key: true });
  step('next is called. The copy goes from its pocket on the pile, and there it counts: 0 and 1 is 1.', ['v1-call', 'self.frames.push(Frame {', 'push'], { film: 6 });
  step('return throws the values of the call away. The copy goes too, with all that was counted.', ['v1-return', 'self.stack.cut(frame.base);', 'cut(frame.base)'], { film: 2, sound: 'hit' });
  const m = createVm({ version: 1, program: PROGRAMS.counter() }); let n = 0; while (n < 2 && m.step()) if (m.ops[m.line].what === 'return') n++;
  step('1 again. The pocket still holds the old 0, and every call starts from there.', ['v1-return', 'self.stack.cut(frame.base);', 'cut(frame.base)'], { film: (vm) => vm.calls === 2 && !vm.frames.length, ask: { text: 'next is called a second time. **What does it say?**', options: [['0', '0'], ['1', '1'], ['2', '2']], truth: answer(m) }, answer: 'wrong', sound: 'no', key: true });
  return { steps, end: { say: '<b>The counter never counts.</b> It works on a copy, and the copy is thrown away.', go: 'Next: v2, share the variable', bad: true } };
}
function v2() {
  const e = episode(2), { step, load, steps } = e; load(PROGRAMS.counter(), 2);
  step('The same counter. count lies on the pile, and next is about to take it along.', null, { sound: 'soft' });
  step('This time count moves into a box. The pile and next both hold a cord to it.', ['v2-capture', '*variable = shared.clone();', 'shared.clone()'], { film: 1, key: true, pace: 620 });
  step('next follows its cord, takes the 0 out, adds 1, and writes the 1 back into the box.', ['v2-store', 'Shared(variable)', 'borrow_mut()'], { film: 6 });
  step('return throws the call away. The box stays, because others still hold a cord to it.', ['v2-load', 'Shared(variable)', 'borrow()'], { film: 2, sound: 'hit' });
  step('The second call finds a 1 in the box, the third one a 2. Now it counts: 1, 2, 3.', ['v2-load', 'Shared(variable)', 'borrow()'], { film: end, answer: 'right', sound: 'yes' });
  load(PROGRAMS.twoCounters()); step('make_counter runs twice, and both times it is over. The two boxes stay: a and b hold the cords.', ['v2-capture', 'value => in_a_box(value),', 'in_a_box(value)'], { film: 10, key: true });
  step('a is called twice, and it says 1, then 2.', ['v2-store', 'Shared(variable)', 'borrow_mut()'], { film: (vm) => vm.calls === 4 && !vm.frames.length, pace: 240 });
  const m = createVm({ version: 2, program: PROGRAMS.twoCounters() }); while (m.step());
  step('1. Every call of make_counter has made a box of its own, so b counts for itself.', ['v2-capture', 'value => in_a_box(value),', 'in_a_box(value)'], { film: end, ask: { text: 'a has counted up to 2. Now b is called for the first time. **What does it say?**', options: [['0', '0'], ['1', '1'], ['3', '3']], truth: answer(m) }, answer: 'right', sound: 'yes' });
  load(PROGRAMS.countdown(1000)); step('countdown(1000) calls countdown(999), and so on. Every call leaves a note, as always.', ['v2-call', 'self.frames.push(Frame {', 'push'], { film: calls(4), pace: 190 });
  step('256 notes, and the spike is full. In Java this is a StackOverflowError.', ['v2-call', 'return Err(TooManyFrames);', 'TooManyFrames'], { film: end, sound: 'no', key: true });
  step('Read the notes: go on in line 9. And line 9 says return. Nobody has anything left to do.', ['v2-call', 'back: self.at,', 'self.at'], { peek: 9, sound: 'soft' });
  return { steps, end: { say: '<b>The spike is full of notes that say nothing.</b> Every caller only waits to hand the result on.', go: 'Next: v3, no note for that', bad: true } };
}
function v3() {
  const e = episode(3), { step, load, steps } = e; load(PROGRAMS.countdown(3), 2);
  step('countdown(3). The program calls it, and that call leaves a note, as always.', null, { sound: 'soft' });
  step('Before the next call the head looks one line ahead. It says return: nothing is left to do here.', ['v3-call', 'if self.program', 'Some(&Return)'], { film: 5, peek: 9, head: 8, key: true });
  step('So there is no new note. The old value goes away, and the 2 slides into its place.', ['v3-call', 'self.stack.remove', 'remove(self.base(), args)'], { film: 1, pace: 620, key: true });
  step('The same with 1 and with 0. One note, one value, however deep it goes.', ['v3-call', 'self.stack.remove', 'remove(self.base(), args)'], { film: calls(4), pace: 230 });
  step('And the way back is short: the only note leads straight to line 2.', ['v3-return', 'self.at = frame.back;', 'frame.back'], { film: end, answer: 'right', sound: 'yes' });
  const m = createVm({ version: 3, program: PROGRAMS.countdown(1000) }); while (m.step());
  load(PROGRAMS.countdown(1000), 2); step(`One. It took ${m.calls.toLocaleString('en-US')} calls, and each of them took over the same note.`, ['v3-call', 'if self.program', 'Some(&Return)'], { film: end, ask: { text: 'Now countdown(1000). **How many notes are on the spike at most?**', options: [['1', 1], ['256', 256], ['1,000', 1000]], truth: m.deepest }, answer: 'right', key: true, sound: 'yes' });
  load(PROGRAMS.factorial(3), 2); step('factorial is different. After its call comes mul, so its number has to wait, and so does its note.', ['v3-call', 'self.open_frame(args)?;', 'open_frame'], { film: calls(4), pace: 230, peek: 10 });
  step('Four notes for factorial(3). The answer is right, but nothing was saved.', ['v3-return', 'self.at = frame.back;', 'frame.back'], { film: end, answer: 'right' });
  load(PROGRAMS.factorial(1000), 2); step('And factorial(1000) fills the spike, here as well.', ['v3-frame', 'return Err(TooManyFrames);', 'TooManyFrames'], { film: end, sound: 'no', key: true });
  return { steps, end: { say: '<b>A thousand calls, one note.</b> But only where the call is the last thing that a function does.', go: null } };
}
export const stories = [v0, v1, v2, v3];
