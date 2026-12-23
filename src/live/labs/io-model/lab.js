/* The server I/O lab as a lab page: what the frame (LabLive.astro, bench.js) needs to know. The rules of the servers are
   in doors.js, the four episodes in story.js, the traffic and what breaks it in live.js, the picture in scene.js. */
import { stage } from './scene.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'Thousands of clients are connected, and most say nothing. How does a server know which one needs it now?',
  versions: [
    { name: 'one worker', say: 'The worker lets one client in and waits at that door until it is done.' },
    { name: 'a worker each', say: 'Every client gets a worker of its own, who waits at that door.' },
    { name: 'a short list', say: 'The kernel lists the doors that have rung, and one worker goes to those.' },
    { name: 'two trays', say: 'Orders go into one tray and finished work comes out of the other.' },
  ],
  code: CODE, pieces: PIECES, stage, stories,
  picture: 'A wall of doors, one for each client. When bytes arrive behind a door its bell rings. Workers stand in front, the kernel lies below, and every walk to it is counted.',

  live: createLive, cell,
  made: 'A walk to the kernel takes 0.07 s here, so you can watch. Slow clients are settings.',
  dials: [
    { id: 'rate', name: 'new clients a second', from: .4, to: 3, start: 1.2, show: (v) => v.toFixed(1) },
  ],
  meters: ['waiting', 'walks per answer', 'workers at doors'],
  harm: [
    { id: 'silent', name: 'A silent client', sub: 'Dan connects and says nothing.' },
    { id: 'half', name: 'Half a request', sub: 'Cat sends the rest much later.' },
    { id: 'burst', name: 'Twelve long requests', sub: 'Each is 8 KB, and all come at once.' },
    { id: 'big', name: 'A big answer', sub: 'Eve asks for 4 MiB and takes it slowly.' },
    { id: 'crowd', name: '10,000 silent clients', sub: 'They connect and say nothing.' },
  ],
  found: (r) => (r.broken === 1 ? 'One client kept waiting' : `${r.broken} clients kept waiting`),
  harmHead: 'Kept waiting',
  harmHint: 'Clients whose whole request has arrived and who still have no answer. Try every version.',

  missions: [
    {
      name: 'The bell rings once', version: 2, how: { once: true },
      story: 'Somebody changed one word in v2: one read for each ring is enough. Only the test with the long request goes red.',
      cut: ['v2-ring', 'while ((n = walk_read'], near: 2, put: 'if ((n = walk_read(door, part, PART)) > 0)', solve: ['burst'],
      hint: 'One read takes 4 KB. What has to arrive so that something stays behind the door?',
      lesson: 'This bell rings for new bytes, not for bytes that already lie there. What one read leaves behind stays for ever, so read in a loop until the door is empty.',
    },
    {
      name: 'The rest that never goes', version: 2, how: { norest: true },
      story: 'Somebody took one line out of v2, as answers always went out in one piece. Only the big answer test goes red.',
      cut: ['v2-send', 'ready_watch_write('], near: 2, solve: ['big'],
      hint: 'What happens to the rest of an answer when the door takes only a part of it?',
      lesson: 'A door that never waits takes what fits and says "later" to the rest. The worker has to ask to be told when there is room, or nobody ever sends the rest.',
    },
  ],
  missionHarm: ['silent', 'half', 'burst', 'big'],
  lead: 'One line of v2 is different, and the small requests all work. Find the client who waits for ever.',
  next: { slug: 'tcp-stack', name: 'TCP stack', say: 'The bytes came in the right order. Who takes care of that when packets get lost?' },
};
