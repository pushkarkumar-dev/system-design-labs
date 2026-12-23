/* A function runtime as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The runtime is in rooms.js, the four nights in story.js, the traffic and the harms in live.js, the house in picture.js. */
import { createStage } from './picture.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'A function that nobody calls should cost nothing. Then somebody calls, and waits for a room to be built. How short can that wait be?',
  versions: [
    { name: 'a room per call', say: 'Every call gets a new room. It is thrown away when the call is over.' },
    { name: 'the light stays on', say: 'A room stays open for a while, and the next call uses it again.' },
    { name: 'a photo', say: 'A new room begins with a copy of a finished one, so nothing is built twice.' },
    { name: 'new dice', say: 'After the copy, every room makes new what must not be the same.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'A house at night. A lit window is an open room with a table of numbers on its wall. Callers stand in the rooms, and their tickets lie on a shelf below.',

  live: createLive, cell,
  made: 'Here a table takes 800 ms and one look 50 ms. All of it is shown 5 times slower.',
  dials: [
    { id: 'rate', name: 'calls a second', from: 1, to: 15, start: 4, log: true, show: (v) => `${v}` },
    { id: 'init', name: 'Building the table takes', from: 200, to: 2000, start: 800, pane: true, versions: [0, 1], show: (v) => `${v} ms`, hint: 'The start-up code of the function. A new room runs it before the first call.' },
    { id: 'keep', name: 'An empty room stays open', from: 1, to: 60, start: 5, log: true, pane: true, versions: [1, 2, 3], show: (v) => `${v} s`, hint: 'Longer means fewer callers wait, and you pay for more rooms that do nothing.' },
  ],
  meters: ['rooms open', 'had to wait', 'wrong answers'],
  harm: [
    { id: 'ten', name: 'Ten at once', sub: 'Ten people call at the same moment.' },
    { id: 'hour', name: 'An hour of silence', sub: 'Then three people call.' },
    { id: 'crash', name: 'A call that crashes', sub: 'Then five more call, one after the other.' },
    { id: 'hang', name: 'A call that never ends', sub: 'Five more call while it hangs.' },
  ],
  found: (r) => (r.errors ? `${r.errors} ${r.errors === 1 ? 'caller' : 'callers'} got an error` : `${r.broken} ${r.broken === 1 ? 'caller' : 'callers'} let down`),
  harmHead: 'Callers let down',
  harmHint: 'Let down means: waited for a new table, got an error, or a number somebody else has. Fill the table.',

  missions: [
    {
      name: 'Still on the list', version: 3, how: { staysOnList: true },
      story: 'Somebody took one line out. A free room is handed to a caller, but stays on the list of free rooms. One visitor at a time, all is well.',
      cut: ['take', 'r.free = r.free[:last]'], near: 3, solve: ['ten'],
      hint: 'A room takes one caller at a time. When do two callers ask for a room at the same moment?',
      lesson: 'Taking a room must take it off the list, in the same step. Or everybody who comes at once walks into the same room, and it breaks.',
    },
    {
      name: 'The thrifty one', version: 3, how: { keepsBroken: true },
      story: 'Somebody changed one line. A room whose call failed is put back, because opening rooms is expensive. It looks thrifty.',
      cut: ['use', 'room.Close()'], near: 2, put: 'r.giveBack(room)', solve: ['crash'],
      hint: 'It only matters after something has gone wrong in a room. What can go wrong there?',
      lesson: 'After a crash or a timeout nobody knows what is left in that room. Close it. The next caller pays for a new one, and gets an answer.',
    },
  ],
  missionHarm: ['ten', 'hour', 'crash', 'hang'],
  lead: 'One line is wrong in the code, and the house looks fine. Show that it is not: get a caller an error.',
  next: { slug: 'distributed-cron', name: 'Distributed Cron', say: 'A call wakes the function up. What if it has to run every night, and only once?' },
};
