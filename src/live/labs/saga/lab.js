/* Saga as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The system is in saga.js, the four episodes in story.js, the traffic and the trouble in live.js, the rail, the wagon
   and the three counters in picture.js. */
import { createStage } from './picture.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'Three shops have no common undo. Ben must not pay for a lamp that never comes, even when the power fails halfway.',
  versions: [
    { name: 'undo each step', say: 'When a shop says no, the steps before it are undone, the last one first.' },
    { name: 'a log', say: 'Every answer is written to the disk, so that a new coordinator can go on.' },
    { name: 'a key', say: 'Every call has a key, so a shop does it only once. A failed step is undone too.' },
    { name: 'ask again', say: 'No answer? It waits and asks again, and on the way back much longer.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'A rail with one wagon, the order. Below it a log, and three counters: a shelf of lamps, a card with money, a van. At the bottom: what is held, paid and sent.',

  live: createLive, cell,
  made: 'One order after the other. A call takes under a second, a beat of waiting a tenth.',
  dials: [],
  meters: ['all correct', 'paid, no lamp', 'other damage'],
  harm: [
    { id: 'no', name: 'A shop says no', sub: 'The parcel shop has no van.' },
    { id: 'lose', name: 'Lose an answer', sub: 'The card is charged, the answer is lost.' },
    { id: 'away', name: 'No refund for a while', sub: 'Parcel says no, then the card is away.' },
    { id: 'plug', name: 'Pull the plug', sub: 'At any moment. Then it starts again.' },
  ],
  found: (r) => ({ lost: 'Ben paid and got no lamp', twice: 'Ben paid twice', lamp: 'Two lamps for one order', held: 'A lamp is held for nobody' })[r.kind] ?? 'The books are wrong',
  harmHead: 'What goes wrong',
  harmHint: 'Try every version, and fill the table. Can you pull the plug at the worst moment?',

  missions: [
    {
      name: 'A new key for every try', version: 3, how: { newKey: true },
      story: 'Somebody changed one line in v3. Every try now has a number in its key, so the shop log is easier to read.',
      cut: ['v3-do', 'p.Step.Do(ctx, order, key)'], near: 2, put: 'receipt, err = p.Step.Do(ctx, order, newKey(key))', solve: ['lose'],
      hint: 'When does a shop see the same call twice? What does it do if the two keys are not the same?',
      lesson: 'The key names the work, not the try. With a new key the shop thinks it is a new call, and takes the money once more. The undo sends the old key, so it takes back nothing.',
    },
    {
      name: 'No answer, no undo', version: 2, how: { noCancel: true },
      story: 'Somebody made the way back of v2 shorter. A step that has failed did nothing, so why undo it?',
      cut: ['v2-undo', 'asked := past.Done[name] != "" || past.Failed == name'], near: 2, put: 'asked := past.Done[name] != ""', solve: ['lose'],
      hint: 'A step can fail although the shop has done its part. Which button makes that happen?',
      lesson: 'No answer is not a no. The card can be charged and the answer lost. So the step that failed is undone too, and the shop makes sure that an undo for nothing does no harm.',
    },
  ],
  missionHarm: ['no', 'lose', 'plug'],
  lead: 'One line is different in the code, and it looks fine. Show that it is not: make Ben pay for more than he gets.',
  next: { slug: 'service-discovery', name: 'Service Discovery', say: 'Every step called another service. How does it know where that one runs today?' },
};
