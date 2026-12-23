/* The write-ahead log as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The machine is in log.js, the four episodes in story.js, the traffic and the disasters in live.js. */
import { createStage } from '../../floors.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'A shop says OK, and then the power fails. A write-ahead log makes sure that the OK was true.',
  versions: [
    { name: 'memory only', say: 'A list in the memory of the program.' },
    { name: 'a file', say: 'Every record goes into a file and gets a ride to the disk of its own.' },
    { name: 'a shared ride', say: 'Everybody who waits takes the same ride to the disk.' },
    { name: 'old files go', say: 'The log is cut into files, and the old ones are thrown away.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'Four floors from top to bottom: the customers, the memory of the program, the memory of the operating system, and the disk. Records fall down, and an OK goes back up.',

  live: createLive, cell,
  made: 'A ride to the disk takes 5 ms here, shown 100 times slower.',
  dials: [
    { id: 'rate', name: 'writes a second', from: 40, to: 6000, start: 600, log: true, show: (v) => v.toLocaleString('en-US') },
    { id: 'wait', name: 'How long a group waits for more', from: 0, to: 20, start: 0, versions: [2, 3], pane: true, show: (v) => (v ? `${v} ms` : 'not at all'), hint: 'A longer wait fills the ride. But the first one in the group waits for all of it.' },
  ],
  meters: ['waiting', 'wait for an OK', 'records a ride'],
  harm: [
    { id: 'kill', name: 'Kill the program', sub: 'Its own memory is gone.' },
    { id: 'plug', name: 'Pull the plug', sub: 'All memory is gone.' },
    { id: 'tear', name: 'Pull it in mid-ride', sub: 'The last record is torn.' },
    { id: 'flip', name: 'Flip one bit', sub: 'A record on the disk is damaged.' },
  ],
  found: (r) => (r.broken === 1 ? 'One broken promise' : `${r.broken} broken promises`),
  harmHead: 'Broken promises',
  harmHint: 'People who heard OK and lost their record. Try every version, and fill the table.',

  missions: [
    {
      name: 'The fast one', version: 1, how: { sync: false }, rate: 600,
      story: 'Somebody took one line out of v1. The queue is gone, and every test is still green.',
      cut: ['v1-append', 'sync_all()'], near: 2, solve: ['plug'],
      hint: 'A test can kill the program. What can a test not do to your computer?',
      lesson: 'flush() only hands the record to the operating system. That survives a killed program, but not a power cut. No test on a running computer shows the difference.',
    },
    {
      name: 'The tidy one', version: 1, how: { cut: false }, rate: 160,
      story: 'Somebody took one line out of the restart of v1. Reading stops at a torn record anyway, so why cut it off?',
      cut: ['v1-cut', 'file.set_len('], near: 2, solve: ['tear', 'kill'],
      hint: 'One crash is not enough. Tear a record, start again, let new people pay, and start once more.',
      lesson: 'New records go right behind the torn piece. The next start stops there and never reaches them. They are on the disk, with an OK, and nobody finds them.',
    },
  ],
  missionHarm: ['kill', 'plug', 'tear'],
  lead: 'One line is missing in the code, and it looks fine. Show that it is not: make this log break a promise.',
  next: { slug: 'lsm-kv', name: 'LSM-Tree KV Store', say: 'A log is safe, but slow to search. How does a database find one record in it?' },
};
