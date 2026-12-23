/* The search engine as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The four versions are in engine.js, the pages in texts.js, the picture in pages.js, the episodes in story.js, the questions in live.js. */
import { createStage } from './pages.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'You type two words, and the right page is on top. A search engine finds it without opening a single page.',
  versions: [
    { name: 'a list per word', say: 'Each word knows its pages, and two fingers find the common ones.' },
    { name: 'counting', say: 'The page that has the words most often comes first.' },
    { name: 'three rules', say: 'BM25: each time counts less, long pages wait, common words are cheap.' },
    { name: 'small lists', say: 'Only the steps are written down, and the whole index is one file.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'A shelf with small pages. Below it the lists of the two words that somebody asked for, with page numbers in them. On the right the answer: the pages that have both words, the best one on top.',

  live: createLive, cell,
  made: 'The library is tiny, and the pages are made up. The rules are the real ones.',
  dials: [
    { id: 'own', name: 'Your own question', type: 'text', start: '', max: 28, pane: true, hint: 'Type a word or two. Try bread, garden, or a cold oven.' },
    { id: 'k1', name: 'K1, how long repeating helps', from: 0, to: 100, start: 12, versions: [2, 3], pane: true, show: (v) => (v / 10).toFixed(1), hint: 'At 0 it only counts that a word is there. At 10 the bars fill slowly, and 40 times is a lot again.' },
    { id: 'b', name: 'B, how much long pages lose', from: 0, to: 100, start: 75, versions: [2, 3], pane: true, show: (v) => (v / 100).toFixed(2), hint: 'At 0 the length does not matter. Then see what a whole book does.' },
  ],
  meters: ['numbers read', 'in the lists', 'right on top'],
  harm: [
    { id: 'stuff', name: 'Cheat', sub: 'A page with one word, 40 times.' },
    { id: 'book', name: 'Add a whole book', sub: 'It has every word, many times.' },
    { id: 'rewrite', name: 'Rewrite an old page', sub: 'The bread page gets a new text.' },
    { id: 'plug', name: 'Pull the plug', sub: 'While the index is being saved.' },
  ],
  found: (r) => (r.lost === r.of ? 'Nothing is found any more' : r.lost ? 'A page is gone from the answer' : r.broken === 1 ? 'One wrong page on top' : `${r.broken} wrong pages on top`),
  harmHead: 'Wrong page on top',
  harmHint: 'Five questions, asked again after each event. Fill the table, then try to beat v2 with K1 and B.',

  missions: [
    {
      name: 'The lazy one', version: 0, how: { sorted: false }, harm: ['stuff', 'rewrite'],
      story: 'Somebody made v0 faster. A new number goes to the end of its list, because new pages have the largest numbers anyway.',
      cut: ['v0-add', 'list.insert('], near: 1, put: 'list.push(doc);', solve: ['rewrite'],
      hint: 'Does a page always keep the text that it had on its first day?',
      lesson: 'A rewritten page keeps its old number, and that lands at the end of the list. The fingers believe that the lists are sorted, and walk past it.',
    },
    {
      name: 'The short one', version: 3, how: { fresh: false },
      story: 'Somebody made save() shorter. It writes straight into the old file, so there is nothing to rename.',
      cut: ['v3-save', 'fs::rename('], near: 4, solve: ['plug'],
      hint: 'What is on the disk while the file is being written?',
      lesson: 'Creating the file empties it first. When the power fails in the middle, the old index is gone, and the new one is not complete.',
    },
  ],
  missionHarm: ['stuff', 'rewrite', 'plug'],
  lead: 'One line of the code was changed, and it looks fine. Show that it is not: make this engine lose a page.',
  next: { slug: 'vector-index', name: 'Vector Index', say: 'This search needs the same word. What if somebody uses another one?' },
};
