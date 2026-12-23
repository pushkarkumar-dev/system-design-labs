/* The chat about the cake as a lab page: what the frame (LabLive.astro, bench.js) needs to know. The clocks are in
   clocks.js, their picture in chat.js, the four episodes in story.js, the traffic and its tests in live.js. */
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { createStage } from './chat.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'No two clocks agree, so an answer can stand above its question. Logical clocks find the right order without a clock.',
  versions: [
    { name: 'the clock on the wall', say: 'Every line gets the time of the phone that wrote it.' },
    { name: 'one number', say: 'Everybody counts, and every message brings its number along.' },
    { name: 'a number for each', say: 'A stamp says for every person how much was known of them.' },
    { name: 'time and a counter', say: 'The highest time that is known, and a small counter behind it.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'Three people, each with a clock or a counter and a line on which everything gets a stamp. Slanted lines are messages. On the right, the log is sorted by the stamps.',
  live: createLive, cell,
  made: 'The people are simulated. How long a message takes is a setting, not a measurement.',
  dials: [
    { id: 'late', name: 'seconds from Ana to Cem', from: 1, to: 9, start: 3, show: String },
    { id: 'wrong', name: 'Ben’s clock', from: -20, to: 20, start: -10, pane: true, versions: [0, 3], show: (v) => (v ? `${Math.abs(v)} seconds ${v < 0 ? 'slow' : 'fast'}` : 'right'), hint: 'How wrong his clock is. In v0 it moves his lines up or down in the log, in v3 it does not.' },
  ],
  meters: ['in the wrong place', 'numbers in a stamp'],
  harm: [
    { id: 'slow', name: 'A slow clock', sub: 'Ben is ten seconds late, and answers.' },
    { id: 'knew', name: 'Who knew it?', sub: 'Cem answers before he was asked.' },
    { id: 'year', name: 'A clock a year ahead', sub: 'Ana writes one line with it.' },
    { id: 'when', name: 'What was at that time?', sub: 'Somebody wants a line by its time.' },
    { id: 'many', name: '1,000 people', sub: 'How large does a stamp get?' },
  ],
  harmHead: 'What goes wrong',
  harmHint: 'Every test starts on a fresh morning. Fill the table: no version passes all five.',
  found: (r) => (r.broken === 1 ? 'One wrong stamp' : `${r.broken} wrong stamps`),

  missions: [
    {
      name: 'Happy new year', version: 3, how: { trust: true },
      story: 'A line was refused, and somebody complained. So the check got switched off, only for today. Nothing bad has happened so far.',
      cut: ['v3-receive', 'if msg.Wall > now+MaxAhead {'], near: 1, put: 'if false {', solve: ['year'],
      hint: 'What did the check compare? Think of a clock that is very wrong, for one line only.',
      lesson: 'One wrong clock was enough, and setting it right did not help: the others had taken over its time and will never go back. This lab had no such check until December 2026, and its 13 tests were green.',
    },
    {
      name: 'The wrong suspect', version: 2, how: { own: true },
      story: 'The message is from Ben, so somebody takes only Ben’s number out of it and not all three. Shorter, and the chat works as before.',
      cut: ['v2-receive', 'for name, n := range msg.Seen {'], near: 1, put: 'if name, n := msg.Name, msg.Seen[msg.Name]; n > 0 {', solve: [{ dial: ['late', 9] }, 24],
      hint: 'Cem can hear of Ana’s question in two ways. What if her own message is the slower one?',
      lesson: 'Cem had heard of Ana’s question from Ben, but his stamp has a 0 for Ana, as if he had known nothing. Who gets a message also gets everything that its writer knew. Two tests of the lab notice this.',
    },
  ],
  missionHarm: ['slow', 'year', 'many'],
  lead: 'One line is different in the code, and it looks fine. Show that it is not: get a stamp that tells a lie.',
  next: { slug: 'crdt', name: 'CRDTs', say: 'Two changes happened at the same time. How do you keep both?' },
};
