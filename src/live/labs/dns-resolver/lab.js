/* The DNS resolver as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The resolver is in names.js, the tree and the notebook in stage.js, the three episodes in story.js, the traffic in live.js. */
import { createStage } from './stage.js';
import { stories } from './story.js';
import { cell, createLive, NAMES } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'Your computer needs a number and you typed a name. Nobody knows all names, so a resolver asks around.',
  versions: [
    { name: 'walk every time', say: 'Every question goes from the root, one name server after the other.' },
    { name: 'write answers', say: 'An answer is written into a notebook, for as long as its owner allows.' },
    { name: 'write the way', say: 'Who knows more, and "no such name", are written down too.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'A tree of names hangs from the root. A light walks from the resolver to its name servers and back. A notebook beside it holds lines, each with a ring of time.',

  live: createLive, cell,
  made: 'A tiny world inside the page: nothing is asked over the network.',
  dials: [
    { id: 'speed', name: 'seconds of clock a second', from: 1, to: 100, start: 8, log: true, show: (v) => String(Math.round(v)) },
    { id: 'site', name: 'Who do you want to ask for?', type: 'choice', start: NAMES[0], options: NAMES.map((n) => [n, n.slice(0, -1)]), pane: true, hint: 'Pick a name, and watch how far the question has to walk.' },
    { id: 'typed', name: 'Or type a name', type: 'text', start: '', max: 40, pane: true, hint: 'This tiny world only knows the names in the tree.' },
  ],
  meters: ['questions sent', 'asked the root', 'from notes'],
  harm: [
    { id: 'mail', name: 'A second name', sub: 'www is known. Now mail, same site.' },
    { id: 'typo', name: 'A typing mistake', sub: 'wwww.example.com, ten times.' },
    { id: 'move', name: 'The site moves', sub: 'Right after Ana has asked for it.' },
    { id: 'down', name: 'The root goes dark', sub: 'Then Ben asks for www and mail.' },
    { id: 'liar', name: 'A stranger answers', sub: 'A false reply arrives first.' },
  ],
  found: (r) => (r.harm === 'liar' ? (r.fooled ? 'A false address' : 'Not fooled') : r.harm === 'move' ? `Old for ${r.old} seconds` : r.harm === 'down' ? `${r.found} of 2 names` : `${r.sent} questions`),
  harmHead: 'What it cost',
  harmHint: 'Questions, seconds of old news, names found. Try every version.',

  missions: [
    {
      name: 'It has the right name', version: 2, how: { anyNumber: true },
      story: 'Somebody shortened a line of v2. A reply that answers our question must be ours, they said. One test turns red.',
      cut: ['ask', 'if m.ID != query.ID || m.Question != q {'], near: 2, put: 'if m.Question != q {', solve: ['liar'], harm: ['liar', 'move'],
      hint: 'Anybody can send a packet. Let somebody else answer before the real server does.',
      lesson: 'The question is easy to guess, a number out of 65,536 is not. Without it a stranger’s reply is written down for a day, and everybody who asks gets it.',
    },
    {
      name: 'The line that never ages', version: 2, how: { fullTime: true },
      story: 'Somebody changed one line of v2. Why count down the time, when the owner said 300 seconds? One test turns red.',
      cut: ['left', 'some[i].TTL = uint32'], near: 2, put: 'some[i].TTL = records[i].TTL', solve: ['move'], harm: ['move', 'liar'],
      hint: 'Ana asks late, when the line is old. Then let the owner move the site.',
      lesson: 'Ana got a full 300 seconds for a line with 100 left. Each notebook that asks another one starts the clock again, so an old address lives on and on.',
    },
  ],
  missionHarm: ['liar', 'move'],
  lead: 'One line is different in the code, and it looks fine. Show that it is not: get somebody a wrong address.',
  next: { slug: 'cdn-edge', name: 'CDN Edge Node', say: 'The name leads to a server close to you. How can it have the page already?' },
};
