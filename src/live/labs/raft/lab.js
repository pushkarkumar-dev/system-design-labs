/* Raft as a lab page: what the frame (LabLive.astro, bench.js) needs to know. The servers are in raft.js, how they look in
   picture.js, the four episodes in story.js, the traffic and the disasters in live.js. */
import { createStage } from './picture.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'A server says OK to a customer, and then it dies. Raft lets five servers keep one list, so that the OK stays true.',
  versions: [
    { name: 'one leader', say: 'Clocks and votes choose a leader. Only the leader has the list.' },
    { name: 'most have it', say: 'OK means that three of five servers have the entry.' },
    { name: 'on the disk', say: 'Every server writes its list down before it says anything.' },
    { name: 'snapshots', say: 'Old entries melt into one block, so the lists stay short.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'Five servers side by side on one cable. Below each one stands its list, a pile of bricks: glass while an entry is not safe yet, stone when it is. The leader wears a crown, and a line shows up to where the lists are safe.',

  live: createLive, cell,
  made: 'A message takes 10 to 20 ms, shown 25 times slower. The wait for a leader is sped up.',
  dials: [
    { id: 'rate', name: 'bookings a second', from: 2, to: 60, start: 20, log: true, show: String },
    { id: 'delay', name: 'How long a message takes', from: 1, to: 160, start: 10, log: true, pane: true, show: (v) => `${v} ms`, hint: 'A server waits 150 to 300 ms for its leader. What happens when a message takes nearly as long?' },
    { id: 'loss', name: 'Messages that get lost', from: 0, to: 60, start: 0, pane: true, show: (v) => (v ? `${v} of 100` : 'none'), hint: 'Everything is sent again until it arrives. So what does the loss cost?' },
  ],
  meters: ['waiting', 'wait for an OK', 'entries in a list'],
  harm: [
    { id: 'leader', name: 'Switch the leader off', sub: 'The others have to choose a new one.' },
    { id: 'split', name: 'Cut the cable', sub: 'The leader is with two, the others are three.' },
    { id: 'alone', name: 'Cut one server off', sub: 'It comes back later, and wants to lead.' },
    { id: 'plug', name: 'Pull all five plugs', sub: 'All memory is gone.' },
  ],
  found: (r) => (r.broken === 1 ? 'One broken promise' : `${r.broken} broken promises`),
  harmHead: 'Broken promises',
  harmHint: 'People who heard OK and lost their seat. Try every version, and fill the table. The servers can be pressed too.',

  missions: [
    {
      name: 'The generous voter', version: 2, how: { vote: false }, rate: 24,
      story: 'Somebody took one line out of v2. Now a server gives its vote to anybody who asks first. Elections still work, and they are even faster.',
      cut: ['v2-vote', 'n.knowsEnough(m) &&'], near: 2, solve: ['alone'],
      hint: 'Who has missed something, and still wants to lead? Let a server be away for a while.',
      lesson: 'A server that was away came back and won, with a short list. Then it made all the others as short as itself. The line looks like a detail of the election, but it is what keeps an OK true.',
    },
    {
      name: 'The copy in the head', version: 2, how: { save: false }, rate: 24,
      story: 'Somebody took one line out of v2. A server says "I have it" before the entry is on its disk. Everything got faster, and one dead server changes nothing.',
      cut: ['v2-append', 'n.save()'], near: 2, solve: ['plug'],
      hint: 'One crash is not enough: the others still have the entry in their heads. When do all heads go dark?',
      lesson: 'Three servers said "I have it", and only the leader had it on a disk. After the power cut the others could choose a leader without it. An answer is a promise, so write first and speak after.',
    },
  ],
  missionHarm: ['leader', 'alone', 'plug'],
  lead: 'One line is missing in the code, and it looks fine. Show that it is not: make this cluster break a promise.',
  next: { slug: 'dist-lock', name: 'Distributed Lock Service', say: 'A group can agree. Can it also make sure that only one worker writes?' },
};
