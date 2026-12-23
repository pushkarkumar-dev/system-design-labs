/* The RPC framework as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The wire is in wire.js, the four episodes in story.js, the traffic and what breaks it in live.js, the picture in scene.js. */
import { stage } from './scene.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'Call a function in another house, through a pipe that knows only letters. Whose answer is it, and when do you stop waiting?',
  versions: [
    { name: 'one read, one message', say: 'Whatever has arrived is taken for the whole message.' },
    { name: 'length first', say: 'Four bytes in front say how long a message is.' },
    { name: 'a number each', say: 'Every call has a number, and its answer carries the same one.' },
    { name: 'a fence', say: 'A call that goes wrong costs only the one who made it.' },
  ],
  code: CODE, pieces: PIECES, stage, stories,
  picture: 'A shop on the left, its stock room on the right, and a glass pipe between them. Questions travel to the right and answers to the left, letter by letter.',

  live: createLive, cell,
  made: 'To count a packet takes 5 ms here, shown 40 times slower.',
  dials: [
    { id: 'far', name: 'ms to the stock room', from: 2, to: 40, start: 20, log: true, show: (v) => String(v) },
    { id: 'lump', name: 'Letters in a lump', from: 5, to: 1400, start: 1400, log: true, pane: true, show: (v) => v.toLocaleString('en-US'), hint: 'The network cuts the bytes where it likes. Below 60 you see every letter in the pipe.' },
    { id: 'own', name: 'What Ana asks for', type: 'text', start: '', max: 12, pane: true, hint: 'Write a word of your own. With short lumps you see it travel.' },
  ],
  meters: ['standing in line', 'wait for an answer', 'counted for nobody'],
  harm: [
    { id: 'cut', name: 'Cut it into lumps', sub: 'The pipe hands over 12 letters at a time.' },
    { id: 'slow', name: 'Ask for everything', sub: 'One call that takes long.' },
    { id: 'leave', name: 'Ask, then give up', sub: 'The same call, and nobody waits for it.' },
    { id: 'seven', name: 'Ask for shelf 7', sub: 'There are only three.' },
  ],
  found: (r) => (r.broken === 1 ? 'One caller without an answer' : `${r.broken} callers without an answer`),
  harmHead: 'Others who pay',
  harmHint: 'Callers who hear an error or a wrong number, or stand in line, because of somebody else. Try every version, and fill the table.',

  missions: [
    {
      name: 'The short read', version: 2, how: { short: true },
      story: 'Somebody has replaced one call in v2. It reads eight bytes, as before, and for months nobody had a problem.',
      cut: ['v2-frame', 'io.ReadFull(r, header)'], near: 2, put: 'if _, err = r.Read(header); err != nil {', solve: ['cut'],
      hint: 'You ask the pipe for eight bytes. When does it give you fewer?',
      lesson: 'Read gives you what is there, and that may be three bytes of eight. The rest of the header stays zero, and from then on every length is nonsense. io.ReadFull waits for all eight.',
    },
    {
      name: 'The check that nobody needs', version: 2, how: { check: false },
      story: 'Every answer belongs to a call, so why look? Somebody took one line out of the loop that reads the answers.',
      cut: ['v2-read', 'if reply != nil {'], near: 2, solve: ['leave'],
      hint: 'Is there always somebody who waits for an answer? Think of people without patience.',
      lesson: 'A caller who gives up takes the number off the list. The late answer then finds nobody, and in Go a send on a nil channel waits for ever. It was the only reader, so all other answers stay in the pipe.',
    },
  ],
  missionHarm: ['cut', 'slow', 'leave'],
  lead: 'One line of v2 is different, and it looks harmless. Find out what has to happen before callers get no answer.',
  next: { slug: 'observability', name: 'Observability', say: 'One call starts five others, and one of them is slow. Which one?' },
};
