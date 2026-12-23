/* Kafka-lite as a lab page: what the frame (LabLive.astro, bench.js) needs to know. The log is in tape.js, what it looks
   like in picture.js, the four episodes in story.js, the traffic and the disasters in live.js. */
import { stage } from './picture.js';
import { stories } from './story.js';
import { cell, createLive, found } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'A queue forgets a message once it is read. A log keeps it, and every reader only remembers its place.',
  versions: [
    { name: 'a list', say: 'A list in the memory of the program. Reading takes nothing away.' },
    { name: 'a file', say: 'Every message goes to the end of one file. A search starts at the front.' },
    { name: 'files with tabs', say: 'The tape is cut into files, and every 4th message has a tab.' },
    { name: 'saved places', say: 'Two tapes, a group of readers, and the broker keeps their place.' },
  ],
  code: CODE, pieces: PIECES, stage, stories,
  picture: 'A long tape with numbered messages. Under it run rails with small carts: each cart is a reader, and its lamp shines at the message it reads. Glass messages are only in memory, stone ones are on the disk.',

  live: createLive, cell, found,
  made: 'Settings: a reader does 5 messages a second. A file has 8. Silent for 3 s means out.',
  dials: [
    { id: 'rate', name: 'orders a second', from: 1, to: 12, start: 3, show: String },
    { id: 'flush', name: 'Messages for one flush', from: 1, to: 12, start: 4, versions: [1, 2, 3], pane: true, show: String, hint: 'A bigger number means fewer trips to the disk, and more glass when the power fails.' },
    { id: 'batch', name: 'Messages before a reader saves', from: 1, to: 8, start: 4, versions: [3], pane: true, show: String, hint: 'Saving is work too. But whatever is not saved comes twice after a crash.' },
  ],
  meters: ['messages behind', 'only in memory', 'steps of a search'],
  harm: [
    { id: 'kill', name: 'Kill the broker', sub: 'The program with the tape is gone.' },
    { id: 'plug', name: 'Pull the plug', sub: 'All memory is gone, the disk is not.' },
    { id: 'trip', name: 'Crash a reader', sub: 'It starts again. But where?' },
    { id: 'sleep', name: 'Let a reader hang', sub: 'It is silent, and wakes up much later.' },
  ],
  harmHead: 'Lost or repeated',
  harmHint: 'Messages that were lost, or that a reader got again. Try every version, and fill the table.',

  missions: [
    {
      name: 'Never twice', version: 3, how: { saveFirst: true }, rate: 3,
      story: 'Somebody moved one line in the reader: it saves its place first, and works then. Since that day no mail goes out twice.',
      cut: ['v3-poll', 'return r.broker.CommitOffset('], near: 7, solve: ['trip'],
      hint: 'The bookmark says that a message is done. When is that not true yet?',
      lesson: 'Between the save and the work there is a moment when a message is ticked off, but not done. A crash in this moment means that nobody ever does it. Twice is a nuisance, never is a loss.',
    },
    {
      name: 'The open door', version: 3, how: { anybody: true }, rate: 3,
      story: 'A reader got an error when it saved its place: not the owner. Somebody took the check out, and the error is gone.',
      cut: ['v3-commit', 'if !g.owns('], near: 2, solve: ['sleep'],
      hint: 'Who could save a place that is out of date? Somebody who has slept for a while.',
      lesson: 'A reader that wakes up does not know that others went on without it. With its old place the whole group goes back, and saved work is done again. The error was right.',
    },
  ],
  missionHarm: ['trip', 'sleep', 'kill'],
  lead: 'One line is different in the code, and it looks fine. Show that it is not: lose a message, or make the group go back.',
  next: { slug: 'stream-processor', name: 'Stream Processor', say: 'The events are stored in the order they came. How do you count them when some came late?' },
};
