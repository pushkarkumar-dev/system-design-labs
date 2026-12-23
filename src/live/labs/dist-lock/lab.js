/* The lock as a lab page: what the frame (LabLive.astro, bench.js) needs to know. The locks are in lock.js, how they look in
   picture.js, the four episodes in story.js, the traffic and the disasters in live.js. */
import { createStage } from './picture.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'Two programs change the same balance, and one of them falls asleep. How can a lock stop somebody who does not know the time is over?',
  versions: [
    { name: 'a plain lock', say: 'One key on a hook. Who has it works, and everybody else waits.' },
    { name: 'a time limit', say: 'The key lasts a few seconds, then it runs out by itself. This is a lease.' },
    { name: 'a number', say: 'Every key has a number, and the account refuses an older one. This is a fencing token.' },
    { name: 'kept in Redis', say: 'The key and the counter live in Redis, so the lock server can start again.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'Workers stand on the left. In the middle a key of glass hangs on the hook of the lock server, with a ring of time. On the right the account shows the balance, later behind a door that shows a number.',

  live: createLive, cell,
  made: 'Time runs as yours does. A message takes half a second, and a job takes 3.5 seconds.',
  dials: [
    { id: 'nap', name: 'how long a worker sleeps', from: 1, to: 12, start: 6, show: (v) => `${v} s` },
    { id: 'ttl', name: 'How long a key lasts', from: 2, to: 10, start: 5, pane: true, versions: [1, 2, 3], show: (v) => `${v} s`, hint: 'A sleep that is shorter than this does no harm. Try it.' },
  ],
  meters: ['in the account', 'money lost', 'waiting'],
  harm: [
    { id: 'sleep', name: 'A worker sleeps', sub: 'With the key, and then goes on.' },
    { id: 'crash', name: 'A worker crashes', sub: 'With the key in its hand.' },
    { id: 'restart', name: 'Restart the lock server', sub: 'While somebody has the key.' },
  ],
  found: (r) => (r.lost ? `${r.lost} from the account are lost` : r.stuck ? 'Everybody waits for ever' : 'A good save was refused'),
  harmHead: 'What goes wrong',
  harmHint: 'Try every version, and fill the table. Then change how long the sleep is, and try again.',

  missions: [
    {
      name: 'The door that forgets', version: 2, how: { forget: true },
      story: 'Somebody took one line out of v2. The account still compares the numbers, so it looks as safe as before.',
      cut: ['v2-check', 'd.newest[key] = token'], near: 3, solve: ['sleep'],
      hint: 'A comparison needs something to compare with. Who has to be late?',
      lesson: 'The account compared every number with zero, because it never wrote one down. A check that stores nothing is no check.',
    },
    {
      name: 'The key of somebody else', version: 3, how: { anyRelease: true },
      story: 'Somebody made the release script of v3 shorter. It deletes the lock without looking whose it is.',
      cut: ['v3-release', "redis.call('GET', KEYS[1]) == ARGV[1]"], near: 2, put: 'if true then', solve: ['sleep'],
      hint: 'Who gives back a key that is not theirs any more? Somebody who was away for a while.',
      lesson: 'The sleeper woke up and gave back the key of the next one. A third worker got in at once. So compare before you delete, in one step.',
    },
  ],
  missionHarm: ['sleep', 'crash'],
  lead: 'One line is different in the code, and it looks fine. Show that it is not.',
  next: { slug: 'logical-clocks', name: 'Logical Clocks', say: 'A pause fooled the clock. How do you put events in order without one?' },
};
