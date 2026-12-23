/* The garbage collector as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The three collectors are in heap.js, the picture in room.js, the episodes in story.js, the shop under traffic in live.js. */
import { createRoom } from './room.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'A program makes new objects all day long. A garbage collector finds the ones that nobody needs any more.',
  versions: [
    { name: 'stop and clean', say: 'The program stands still, and everything is looked at.' },
    { name: 'young and old', say: 'Most of the time only the young objects are looked at.' },
    { name: 'a bit at a time', say: 'A few looks, then the program goes on. Then a few more.' },
  ],
  code: CODE, pieces: PIECES, stage: createRoom, stories,
  picture: 'Objects are glass balls that hang from the ceiling on threads. The program stands on the ceiling. What loses its thread falls to the floor, and the collector runs down the threads and paints what it finds.',

  live: createLive, cell,
  made: 'One look of the collector takes 7 ms here, so that you can see it.',
  dials: [
    { id: 'goods', name: 'goods that the shop keeps', from: 20, to: 100, start: 40, show: String },
    { id: 'looks', name: 'Looks in one step', from: 2, to: 60, start: 12, pane: true, versions: [2], show: String, hint: 'More looks make every stop longer. With too few, the memory is full before the round is over.' },
    { id: 'visitors', name: 'Visitors in a second', from: 1, to: 6, start: 4, pane: true, show: String, hint: 'Every visitor leaves three objects behind, and some leave a cart for a while.' },
  ],
  meters: ['places in use', 'longest stop', 'people waiting'],
  harm: [
    { id: 'rush', name: 'A rush of visitors', sub: 'Thirty people come at once.' },
    { id: 'cut', name: 'Cut five strings', sub: 'Their goods fall to the floor.' },
    { id: 'stock', name: 'New goods arrive', sub: 'Each hangs on the one before.' },
    { id: 'move', name: 'Move half a string', sub: 'Its end hangs on another one.' },
  ],
  found: (r) => (r.broken === 1 ? 'One object is lost' : `${r.broken} objects are lost`),
  harmHead: 'Longest stop, in looks',
  harmHint: 'How long the program stood still in one go. Try every version, and fill the table.',

  missions: [
    {
      name: 'The missing note', version: 1, how: { remember: false },
      story: 'Somebody took one line out of v1. link writes its notes, so who needs a second place that does it?',
      cut: ['v1-age', 'self.remembered.insert(h);'], near: 2, solve: ['stock'],
      hint: 'A note is needed when an old ball holds a young one. When does that happen without a new thread?',
      lesson: 'The upper ball turns to stone before the one that hangs on it. No thread is new, so link never runs. Without the note the collector skips the stone and deletes the young ball below it.',
    },
    {
      name: 'The careless move', version: 2, how: { shade: false },
      story: 'Somebody took one line out of v2. link should only draw a thread, and not work for the collector.',
      cut: ['v2-link', 'self.shade(to);'], near: 2, solve: ['move'],
      hint: 'The collector never comes back to a black ball. What could the program hang on it in the meantime?',
      lesson: 'The end of the string was white, and it hung on a black ball. Its old thread was gone before the light came there. So it stayed white, and white is deleted, although the shop still held it.',
    },
  ],
  missionHarm: ['rush', 'cut', 'stock', 'move'],
  lead: 'One line is missing in the code, and it looks fine. Show that it is not: make this collector delete something that is still in use.',
  next: { slug: 'regex-engine', name: 'Regex Engine', say: 'A short pattern can keep a program busy for years. How?' },
};
