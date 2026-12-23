/* The bytecode machine as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The four machines and their programs are in vm.js, the picture in desk.js, the episodes in story.js, the machines at work in live.js. */
import { createDesk } from './desk.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'Java, Python and many others run on a machine made of software. It has tiny orders, a pile of values, and notes for the way back.',
  versions: [
    { name: 'one note', say: 'A pile of values, and a single note for the way back.' },
    { name: 'a note for each call', say: 'The notes go on a spike, and the top one is used first.' },
    { name: 'shared variables', say: 'What two functions need lies in a box that both can reach.' },
    { name: 'no note at the end', say: 'A call right before return takes over the note of its caller.' },
  ],
  code: CODE, pieces: PIECES, stage: createDesk, stories,
  picture: 'On the left the program, with a yellow head on the line that runs. In the middle a spike with paper notes, one for each open call. On the right the pile of values, and a cord from each note to the place where its values start.',

  live: createLive, cell,
  made: 'It starts with three orders a second, and gets faster and faster.',
  dials: [
    { id: 'room', name: 'notes fit on the spike', from: 16, to: 2000, start: 256, log: true, show: (v) => v.toLocaleString('en-US') },
    { id: 'own', name: 'Your own program', type: 'text', start: '', max: 40, pane: true, hint: 'Try 2 + 3 * double(4), then fib(6) or factorial(20). Where do the signs go, and why?' },
  ],
  meters: ['notes now', 'most at once', 'calls so far'],
  harm: [
    { id: 'fact', name: 'factorial(5)', sub: 'It calls itself, and then it multiplies.' },
    { id: 'count', name: 'A counter', sub: 'Called three times: 1, 2, 3.' },
    { id: 'bank', name: 'An account for two', sub: 'One pays in, the other one looks.' },
    { id: 'deep', name: 'countdown(1000)', sub: 'Nothing is left to do after each call.' },
    { id: 'huge', name: 'factorial(1000)', sub: 'Each call still has to multiply.' },
  ],
  found: (r) => (r.kind === 'lost' ? 'It does not find its way back' : r.kind === 'full' ? 'The spike is full' : `A wrong answer: ${r.said}`),
  harmHead: 'Is the answer right?',
  harmHint: 'Run every program on every version, and fill the table. Which row stays red to the end?',

  missions: [
    {
      name: 'The wrong factorial', version: 1, how: { cut: false },
      story: 'Somebody took one line out of v1. The result goes on top anyway, so why cut? double(5) is still 10.',
      cut: ['v1-return', 'self.stack.cut(frame.base);'], near: 2, solve: ['fact'],
      hint: 'What lies under the result when a function returns? And who takes it from there by mistake?',
      lesson: 'return has to clear away the values of its call. Without that an old n stays below the result, and mul takes it instead of the number that has waited. A test with 100 + double(5) finds this.',
    },
    {
      name: 'The second box', version: 2, how: { share: false },
      story: 'Somebody took one line out of v2. The function gets its box all the same, and a counter still says 1, 2, 3.',
      cut: ['v2-capture', '*variable = shared.clone();'], near: 2, solve: ['bank'],
      hint: 'The counter is one function with one variable. Who else could need the same variable?',
      lesson: 'pay_in got a box, but the pile kept the plain 100. So show found no box there and got a second one, with the old 100 in it. The line lets everybody who comes later find the same box.',
    },
  ],
  missionHarm: ['fact', 'count', 'bank', 'deep'],
  lead: 'One line is missing in the code, and the small programs still work. Find a program that comes out wrong without it.',
  next: { slug: 'garbage-collector', name: 'Garbage Collector', say: 'A program makes new objects all the time. Who cleans up, and when?' },
};
