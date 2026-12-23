/* Distributed cron as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The system is in cron.js and when.js, the four episodes in story.js, the traffic and the disasters in live.js,
   the clock, the letters and the ice in picture.js. */
import { createStage } from './picture.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'One machine can die before nine, and three machines send three reports. How does the report come once, every morning?',
  versions: [
    { name: 'every machine', say: 'Every node looks at the clock, and every node sends.' },
    { name: 'a lease', say: 'Only the node with the lease works. A lease is a lock that runs out by itself.' },
    { name: 'a note', say: 'The store knows which report was the last one, so the next node finds what is missing.' },
    { name: 'a key', say: 'Every report has a key, and the mailbox takes each key only once.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'A big clock on the left. Next to it three nodes under a store. Below them the mailbox of Ana, with one pocket for each report. Letters fly from the nodes into the pockets.',

  live: createLive, cell,
  made: 'A report every minute, on a clock that runs 12 times faster, and slower when it counts.',
  dials: [
    { id: 'lease', name: 'length of the lease', from: 5, to: 60, start: 15, show: (v) => `${v} s` },
    { id: 'when', name: 'When is a report due?', type: 'text', start: '* * * * *', max: 40, pane: true, hint: 'Five fields: minute, hour, day, month, weekday. Try 0 9 13 * 5. Is that Friday the 13th?' },
  ],
  meters: ['came once', 'never came', 'came too often'],
  harm: [
    { id: 'kill', name: 'Kill the working node', sub: 'Five seconds before a report is due.' },
    { id: 'freeze', name: 'Freeze the working node', sub: 'With the report in its hand, for 40 seconds.' },
    { id: 'full', name: 'Fill the mailbox', sub: 'It takes nothing for half a minute.' },
    { id: 'store', name: 'Cut off the store', sub: 'No lease and no notes for 35 seconds.' },
    { id: 'all', name: 'Switch everything off', sub: 'All three nodes, for half a minute.' },
  ],
  found: (r) => (r.letters ? `The same report, ${r.letters} times` : 'A report that never came'),
  harmHead: 'Letters for one report',
  harmHint: 'One letter is right. Try every version, and fill the table.',

  missions: [
    {
      name: 'The key of now', version: 3, how: { keyOfNow: true },
      story: 'Somebody changed the key in v3. The report goes out now, so the key takes the time of now. That looks right.',
      cut: ['key', 'tick.UTC()'], near: 1, put: 'return job.Name + " " + time.Now().UTC().Format(time.RFC3339)', solve: ['freeze'],
      hint: 'Two nodes have to work on the same report, at different moments. Which button does that?',
      lesson: 'The key has to say which report it is, not when it was sent. Two nodes send the same report at different moments, so their keys differ, and the mailbox takes both.',
    },
    {
      name: 'The careful note', version: 2, how: { noteFirst: true },
      story: 'Somebody moved one line in v2 up. First write "done", then send. Now a frozen node sends nothing twice. Try it.',
      cut: ['v2', 'n.Store.Done(job.Name, tick)'], near: 2, solve: ['full'],
      hint: 'The note says that the report is out. When is that not true?',
      lesson: 'Note first, mail second: then nothing comes twice, but a report can be lost for ever. The mailbox said no, and the note already says done. Nobody tries again.',
    },
  ],
  missionHarm: ['kill', 'freeze', 'full'],
  lead: 'One line is different in the code, and it looks fine. Show that it is not: make Ana get no report, or two.',
  next: { slug: 'bytecode-vm', name: 'Bytecode VM', say: 'You know when and where code runs. What does the machine do with one line of it?' },
};
