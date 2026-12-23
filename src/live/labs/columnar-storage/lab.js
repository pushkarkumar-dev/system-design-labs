/* The column store as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The byte counts are in file.js, the picture in stage.js, the four episodes in story.js, the traffic in live.js. */
import { createStage } from './stage.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { kb } from './file.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'A question about a table mostly needs a few columns. A column store reads those and leaves the rest on the disk.',
  versions: [
    { name: 'rows', say: 'The whole first order, then the whole second one, and so on.' },
    { name: 'columns', say: 'All days together, then all cities, then all amounts.' },
    { name: 'groups', say: 'Groups of 1,000 orders, each with its smallest and biggest value.' },
    { name: 'packed', say: 'A value that comes again and again is written once.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'On top a small table of a shop, next to it the bytes read for a question. Below, the file as one long tape of coloured cells. A yellow head runs along it and lights what it reads.',

  live: createLive, cell,
  made: 'The 4,000 orders are made up. Bytes are counted as the lab writes them.',
  dials: [],
  meters: ['questions', 'read in all', 'read a question'],
  harm: [
    { id: 'sum', name: 'Add up all', sub: 'One column of every order.' },
    { id: 'day3', name: 'Only day 3', sub: '500 orders of 4,000.' },
    { id: 'order17', name: 'Show order 17', sub: 'One order, all its fields.' },
    { id: 'shuffle', name: 'Shuffle the rows', sub: 'Then ask for day 3.' },
    { id: 'late', name: 'A late order', sub: 'Day 3 arrives after day 8.' },
  ],
  found: (r) => (r.lost ? 'A lost order' : r.longer ? 'More than v2 reads' : `${kb(r.read)} read`),
  harmHead: 'KB read',
  harmHint: 'Fill the table. Is there one version that wins every row?',

  missions: [
    {
      name: 'Already in order', version: 2, how: { ends: true },
      story: 'Somebody thought the orders come in the order of the days. So the first and the last value of a group are its smallest and its biggest.',
      cut: ['v2-write', 'min_max: column.min_max()'], put: 'blocks.push(Block { place, min_max: column.ends() });', near: 2, solve: ['late'],
      hint: 'While every order is in order, the gates are right. What would make the last value of a group a small one?',
      lesson: 'The late order stands last, so the last gate said 7 to 3. Nothing fits between them, and the group stayed shut. The answer lost orders without any error.',
    },
    {
      name: 'A list for everything', version: 3, how: { words: true },
      story: 'Somebody saw how well the word list packs the cities, and made v3 use it for every column. The file is still far shorter than in v1.',
      cut: ['v3-short', 'let mut best = plain(column);'], put: 'return dictionary(column);', near: 2, solve: ['sum'], harm: ['sum', 'day3', 'order17'],
      hint: 'v3 should never read more than v2. Which question needs a column where no value comes twice?',
      lesson: 'The amounts are all different. The list holds every one of them, and a number for each order comes on top. v3 tries all three ways and keeps the shortest.',
    },
  ],
  missionHarm: ['day3', 'late', 'order17'],
  lead: 'One line is different in the code, and most answers look fine. Show that it is wrong.',
  next: { slug: 'timeseries-db', name: 'Time Series Database', say: 'Equal values pack well. How small does a value get when the next one is almost the same?' },
};
