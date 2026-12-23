/* The CI/CD engine as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The pipeline and the three engines are in shop.js, the picture in picture.js, the episodes in story.js, the traffic in live.js. */
import { stage } from './picture.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'Building everything after every change is slow. Skipping a step is fast, until you skip one that should have run.',
  versions: [
    { name: 'one after another', say: 'One worker builds the ten steps of a shop in a row.' },
    { name: 'three workers', say: 'A step starts as soon as everything that it needs is done.' },
    { name: 'keep old results', say: 'A step with a known key does not run. Its old result comes back.' },
  ],
  code: CODE, pieces: PIECES, stage, stories,
  picture: 'A shop as a building of ten blocks, each standing on what it uses, with small squares made from its key. Below, one line for each worker shows when each step runs.',

  live: createLive, cell,
  made: 'A step takes 2 to 5 seconds here, shown three times faster.',
  dials: [{ id: 'workers', name: 'workers', from: 1, to: 10, start: 3, versions: [1, 2], show: String }],
  meters: ['for this push', 'blocks built', 'from the shelf'],
  harm: [
    { id: 'comment', name: 'A comment in utils', sub: 'Nothing that runs is different.' },
    { id: 'round', name: 'Utils rounds up', sub: 'The tax goes up to the next cent.' },
    { id: 'check', name: 'A new check', sub: 'The command of checkout gets one.' },
    { id: 'env', name: 'A new variable', sub: 'Styles is told to use dark colors.' },
    { id: 'wrong', name: 'A wrong price', sub: 'Somebody types 25 where 250 was.' },
  ],
  found: (r) => (r.harm === 'check' ? 'Green, and the check never ran' : 'The broken shop went out'),
  harmHead: 'Time for the push',
  harmHint: 'Try every version and fill the table. A red field built something that had not changed.',

  missions: [
    {
      name: 'Only its own files', version: 2, how: { own: true },
      story: 'Somebody took one line out of the key. A step forgets what stands below it. Every push is quick and green.',
      cut: ['v2-key', 'addAll("result"'], near: 2, solve: ['round'],
      hint: 'Change something low in the building that a test higher up cares about.',
      lesson: 'The files of checkout had not changed, so its test was skipped and the new rounding went out. A key must hold all that a step reads. Four tests of the lab catch this.',
    },
    {
      name: 'The forgotten command', version: 2, how: { nocmd: true },
      story: 'Somebody took the command out of the key. The files and the results are still in it. Nothing looks different.',
      cut: ['v2-key', 'add("command"'], near: 2, solve: ['check'],
      hint: 'Change what a step does, and leave every file as it is.',
      lesson: 'The old pass came back, so the new check never ran. Green only said that an older command had passed once. Three tests of the lab catch this.',
    },
  ],
  missionHarm: ['round', 'check', 'wrong', 'comment'],
  lead: 'One line is gone from the key, and the pushes look fine. Show that one of them lies.',
  next: { slug: 'container-runtime', name: 'Container Runtime', say: 'The build is done. How does it run without touching anything else on the machine?' },
};
