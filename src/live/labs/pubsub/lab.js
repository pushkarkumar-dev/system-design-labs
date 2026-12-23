/* The pub/sub broker as a lab page: what the frame (LabLive.astro, bench.js) needs to know. The broker is in broker.js,
   what it looks like in picture.js, the four episodes in story.js, the traffic and the disasters in live.js. */
import { stage } from './picture.js';
import { stories } from './story.js';
import { cell, createLive, found } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'Three readers want every goal, and one of them is slow. A broker gives each a copy, and the others need not wait.',
  versions: [
    { name: 'one by one', say: 'The sender takes each goal to every reader, one after the other.' },
    { name: 'a tube each', say: 'Every reader has a tube. A copy goes in, and the sender goes on.' },
    { name: 'kept until done', say: 'A goal stays until the reader says done. A failed one is tried again.' },
    { name: 'a lane per match', say: 'Goals of one match stay in their order. Other matches go on.' },
  ],
  code: CODE, pieces: PIECES, stage, stories,
  picture: 'On the left three football pitches with the true score. Every goal is a marble that runs through a pipe into the tubes of three readers: an app, a newspaper and a bar. A wrong score turns red.',

  live: createLive, cell, found,
  made: 'Settings: the newspaper needs 3 seconds for a goal, the others 1. A tube holds 4.',
  dials: [
    { id: 'rate', name: 'goals a minute', from: 6, to: 30, start: 14, show: String },
    { id: 'full', name: 'When a tube is full', type: 'choice', start: 'drop', options: [['drop', 'The copy is lost'], ['block', 'The sender waits']], versions: [1, 2, 3], pane: true, hint: 'Try it with a slow newspaper.' },
  ],
  meters: ['in the pipe', 'goals lost', 'wrong scores'],
  harm: [
    { id: 'slow', name: 'Slow newspaper', sub: 'It needs 8 seconds for a goal.' },
    { id: 'down', name: 'Its server says no', sub: 'Two goals, and the first try fails.' },
    { id: 'crash', name: 'Crash a reader', sub: 'With a goal in its hands.' },
    { id: 'name', name: 'A name it cannot read', sub: 'The newspaper fails on it every time.' },
    { id: 'leave', name: 'The newspaper closes', sub: 'It takes no more goals.' },
  ],
  harmHead: 'Lost, late or wrong',
  harmHint: 'Goals that were lost, came late, or turned a score back. Try every version, and fill the table.',

  missions: [
    {
      name: 'The empty case', version: 1, how: { stuck: true, slowPaper: true }, full: 'block', rate: 30, harm: ['leave'],
      story: 'One case in v1 looked like it did nothing, so it was taken out. A test turned red, and was called flaky.',
      cut: ['v1-put', 'case <-t.left:'], near: 2, solve: ['leave'],
      hint: 'When does somebody stop emptying a tube? Make it happen while the sender waits.',
      lesson: 'An empty case can be the way out. Without it the sender waits for room in a tube that no one will ever empty, and every reader behind it waits too.',
    },
    {
      name: 'The end of the line', version: 3, how: { toBack: true }, harm: ['down', 'crash', 'leave'],
      story: 'A goal that failed now goes to the end of the list, like everybody who has to try again.',
      cut: ['v2-retry', 'it.due = in.clock.Now().Add(pause)'], near: 3, put: 'it.due = in.clock.Now().Add(pause); in.toTheBack(it)', solve: ['down'],
      hint: 'Fail one goal that has a newer goal of its match behind it. Then watch the score.',
      lesson: 'The order of a key is the order of the list. A failed goal that moves to the back lets the next goal of its match pass, and the old score comes last. Two tests of v3 turn red.',
    },
  ],
  missionHarm: ['down', 'crash', 'leave'],
  lead: 'One line of the code is missing or changed, and it looks fine. Show that it is not: stop the sender, or turn a score back.',
  next: { slug: 'message-queue', name: 'Message Queue', say: 'Everybody got a copy. What if one worker, and only one, should do the job?' },
};
