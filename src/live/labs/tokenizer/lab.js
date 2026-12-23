/* The tokenizer as a lab page: what the frame (LabLive.astro, bench.js) needs to know. The tokenizers are in bpe.js, the
   four episodes in story.js, the traffic and what breaks it in live.js, and the letters on the tiles in tiles.js. */
import { stories } from './story.js';
import { cell, createLive, PAGE_LETTERS, ROOM, SPEED } from './live.js';
import { CODE, PIECES } from './code.js';
import { stage } from './tiles.js';

export const lab = {
  one: 'A language model reads numbers, not letters. Glue the right letters together, and it has much less to read.',
  versions: [
    { name: 'one for each letter', say: 'A list of letters, and a number for each of them.' },
    { name: 'bytes and glue', say: 'Bytes, and the two that stand side by side most often become one.' },
    { name: 'cut, then glue', say: 'The text is cut into words first, and no glue gets over a gap.' },
    { name: 'count once', say: 'Equal words are counted once, and only what changes is counted again.' },
  ],
  code: CODE, pieces: PIECES, stage, stories,
  picture: 'Letters stand in a row like tiles. Tiles that are often side by side are glued together, and under each tile is its number. Below, the model reads the tokens one by one.',

  live: createLive, cell,
  made: `Settings: the model can see ${ROOM} tokens, and a training reads ${SPEED.toLocaleString('en-US')} pairs a second.`,
  dials: [
    { id: 'rate', name: 'letters a second', from: 4, to: 40, start: 11, show: String },
    { id: 'text', name: 'Your own words', type: 'text', start: 'my dog is a cat', max: 24, pane: true, hint: 'Type, and watch how it is cut. Try your name, a long word, or another language.' },
    { id: 'rules', name: 'Rules in the glue book', from: 0, to: 144, start: 144, versions: [1, 2, 3], pane: true, show: String, hint: 'Fewer rules, smaller tokens. With none, every byte is a token.' },
  ],
  meters: ['letters a token', 'letters in view', 'lost letters'],
  harm: [
    { id: 'emoji', name: 'Send a smile', sub: 'The story never had one.' },
    { id: 'dogs', name: 'One word, three places', sub: 'Is it always cut the same way?' },
    { id: 'page', name: 'Paste a whole page', sub: `${PAGE_LETTERS.toLocaleString('en-US')} letters at once.` },
    { id: 'train', name: 'Change the story', sub: 'Everything is learned again.' },
  ],
  found: (r) => r.found || r.cell[2],
  harmHead: 'What goes wrong',
  harmHint: 'Every version has its own weak spot. Find them all, and fill the table.',

  missions: [
    {
      name: 'The quick chat', version: 3, how: { join: false },
      story: 'A chat wants to show every token the moment it comes. So somebody turns each one into text on its own, and it looks fine.',
      cut: ['v1-decode', 'data = b"".join('], put: 'data = "".join(self.token_to_str(i) for i in ids)', near: 2, solve: ['emoji'],
      hint: 'An English letter is one byte. What is not?',
      lesson: 'One letter can be spread over several tokens. A smile is four bytes, and one of them alone is no text. A chat has to wait until a letter is complete. Tests with English words never show this.',
    },
    {
      name: 'The good memory', version: 3, how: { fresh: false },
      story: 'Somebody tidied up v3 and took out one line. It ran before every training and seemed to do nothing. 95 of 96 tests are still green.',
      cut: ['v3-start', 'self.cache = {}'], near: 2, solve: ['train'],
      hint: 'The first training is fine. When is something in the cache out of date?',
      lesson: 'The cache keeps the numbers of the old book. After a new training they stand for other letters, so known words turn into nonsense, and no error is reported.',
    },
  ],
  missionHarm: ['emoji', 'dogs', 'page', 'train'],
  lead: 'One line of the code is different, and it looks fine. Show that it is not: find what breaks it.',
  next: { slug: 'transformer', name: 'Transformer from Scratch', say: 'The text is a row of numbers now. How does a model guess the next one?' },
};
