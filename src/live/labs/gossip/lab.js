/* Gossip as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The protocol is in swim.js, what only this lab draws in stage.js, the four episodes in story.js, the traffic and the
   accidents in live.js. */
import { createStage } from './stage.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'A server dies and nobody is told. Eight servers keep their own list of who is there, and have to find out by talking.',
  versions: [
    { name: 'whole lists', say: 'Twice a second a server sends its whole list to three others.' },
    { name: 'are you there?', say: 'Once a second a server asks another one. No answer means dead.' },
    { name: 'a suspect may object', say: 'A silent server is a suspect first, and has five seconds to say that it is alive.' },
    { name: 'only the news', say: 'Only changes travel, on the questions and answers that go out anyway.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'Eight servers around a table. Each has a row of eight lamps, its list: blue for alive, orange for suspect, red for dead. Messages fly across. In the middle, the number of wrong entries.',

  live: createLive, cell,
  made: 'A message takes 70 ms here, and the clock runs at three quarters of real speed.',
  dials: [
    { id: 'secs', name: 'seconds a server stands still', from: 1, to: 20, start: 4, show: (v) => `${v} s` },
    { id: 'pct', name: 'Messages lost in "Lose messages"', from: 5, to: 40, start: 20, pane: true, show: (v) => `${v}%`, hint: 'Every message can get lost on the way. v1 calls healthy servers dead for that.' },
  ],
  meters: ['wrong entries', 'each server sends'],
  harm: [
    { id: 'kill', name: 'Cut the power', sub: 'One server dies. Nobody is told.' },
    { id: 'freeze', name: 'Let one stand still', sub: 'It works again a few seconds later.' },
    { id: 'split', name: 'Split the network', sub: 'Two halves, for eight seconds.' },
    { id: 'loss', name: 'Lose messages', sub: 'For twelve seconds, on every cable.' },
  ],
  found: (r) => `${r.broken} wrong ${r.broken === 1 ? 'entry' : 'entries'}`,
  harmHead: 'Wrong entries',
  harmHint: 'Lines on the lists that are still wrong when it is over. Eight servers have 56 lines about each other.',

  missions: [
    {
      name: 'The forgotten clock', version: 2, secs: 3, how: { clock: true },
      story: 'Somebody took one line out of v2, and a test turns red: dead, although it was away for a moment only. Make it happen here.',
      cut: ['v2-clock', 'delete(n.suspects, m.Addr)'], near: 2, solve: ['freeze'],
      hint: 'The clock of a suspect starts when somebody hears of it. Who stops it when the suspect answers?',
      lesson: 'The clock runs on although the server has objected. Five seconds later it kills a server that works. That server objects again, and the next clock runs out again.',
    },
    {
      name: 'One sign too many', version: 2, how: { again: true },
      story: 'Somebody wrote >= where v2 had >, and a test says that a dead server is not found. Hearing news twice looks harmless. Why not?',
      cut: ['v2-hear', 'm.Status > old.Status'], near: 2, put: 'm.Status >= old.Status', solve: ['kill'],
      hint: 'A dead server never objects. How often does "suspect" reach each list in five seconds, and what starts then?',
      lesson: 'Every repeat of "suspect" now counts as news, and starts the five seconds again. The lists repeat it twice a second, so the clock of a dead server never runs out.',
    },
  ],
  missionHarm: ['kill', 'freeze'],
  lead: 'One line is different in the code, and it looks harmless. Show that this cluster keeps a wrong list.',
  next: { slug: 'raft', name: 'Raft Consensus', say: 'Gossip spreads news, but it decides nothing. How do five servers agree on one order?' },
};
