/* The inference engine as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The rules are in engine.js, the picture in belt.js, the four episodes in story.js, the traffic and the rush in live.js. */
import { createStage } from './belt.js';
import { stories } from './story.js';
import { cell, createLive, found } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'A hundred people ask at once, and nobody knows how long an answer will be. This engine looks again before every single word.',
  versions: [
    { name: 'read it all again', say: 'One person at a time. For every new word the GPU reads the whole text again.' },
    { name: 'keep notes', say: 'The KV cache: whatever the GPU has read once stays in memory.' },
    { name: 'a fixed group', say: 'A static batch: up to four people together, and nobody in or out until all are done.' },
    { name: 'look again', say: 'Continuous batching: before every pass it decides again who takes part. The memory comes in blocks.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'A belt that runs to the right. Every column is one pass of the GPU, every lane is a person with their words. People wait in a line above, and the memory with one note for each word is below.',

  live: createLive, cell, found,
  made: 'A pass takes 100 ms here, and 10 ms more for each token. Shown 3 times slower.',
  dials: [
    { id: 'rate', name: 'people a minute', from: 20, to: 600, start: 90, log: true, show: (v) => v.toLocaleString('en-US') },
    { id: 'limit', name: 'The longest answer', from: 5, to: 40, start: 20, versions: [2, 3], pane: true, show: (v) => `${v} words`, hint: 'v2 keeps room for all of them, for everybody. v3 takes a block when it needs one.' },
    { id: 'block', name: 'Words in a block', type: 'choice', start: '4', options: [['1', '1'], ['4', '4'], ['16', '16']], versions: [3], pane: true, hint: 'In big blocks a lot of room stays empty. Small ones make long lists.' },
  ],
  meters: ['waiting', 'first word after', 'words a second'],
  harm: [
    { id: 'rush', name: 'Eight at once', sub: 'They come at the same moment.' },
    { id: 'letter', name: 'A long letter', sub: 'The next in line has 29 tokens.' },
    { id: 'story', name: 'A long story', sub: 'The next in line wants 40 words.' },
  ],
  harmHead: 'Gave up',
  harmHint: 'People who waited 3 seconds without a word. Try every version, and fill the table.',

  missions: [
    {
      name: 'The one who came back', version: 3, how: { forget: false }, rate: 50,
      story: 'Somebody took one line out of v3. It is even faster now, and most answers are fine.',
      cut: ['v3-preempt', 'request.cached = 0'], near: 1, solve: ['rush'],
      hint: 'The line only matters for people who are sent back. When does that happen?',
      lesson: 'Whoever comes back gets new blocks, and in them lie the notes of other people. Without this line the engine takes them for its own. The red words are what GPT-2 really wrote then.',
    },
    {
      name: 'The polite queue', version: 3, how: { jump: true }, rate: 300,
      story: 'Somebody changed one word in v3. Nobody waits behind a big request any more, and the GPU is always full.',
      cut: ['v3-admit', 'break'], put: 'continue', near: 2, solve: ['letter'],
      hint: 'Everybody can be passed now. Who needs so much room that there is always somebody smaller?',
      lesson: 'A big request needs many free blocks at once. When small ones may go first, they take every block that gets free, and it waits for good.',
    },
  ],
  missionHarm: ['rush', 'letter', 'story'],
  lead: 'One line is different in the code, and it looks fine. Show that it is not: make somebody get a wrong answer, or none.',
  next: { slug: 'speculative-decoding', name: 'Speculative Decoding', say: 'A big model writes one token at a time. Can a small one write ahead?' },
};
