/* The regex engine as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The three engines are in regex.js, the picture in map.js, the episodes in story.js, the engines at work in live.js. */
import { createMap } from './map.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'A pattern can have millions of ways through. Try them one by one and a short text jams a server. Or walk all ways at once.',
  versions: [
    { name: 'one try at a time', say: 'Follow one way. At a dead end, go back to the newest fork and try the other one.' },
    { name: 'all ways at once', say: 'Light every place where the search could be, and move all lights together.' },
    { name: 'remember each step', say: 'Each set of lights becomes a card. A known step is one jump.' },
  ],
  code: CODE, pieces: PIECES, stage: createMap, stories,
  picture: 'On top the pattern as a small railway map with stations and forks. Under it the text, one letter in each field. Below, the tries as a bush of threads, a row of marks, or numbered cards.',

  live: createLive, cell,
  made: 'The searches run in your browser. The speed of the animation is a setting.',
  dials: [
    { id: 'table', name: 'Steps the table of v2 can hold', from: 8, to: 10000, start: 32, log: true, pane: true, versions: [2], show: (v) => v.toLocaleString('en-US'), hint: 'The lab holds 10,000. A small table fills up while you watch.' },
    { id: 'pattern', name: 'Your own pattern', type: 'text', start: '^(a+)+$', max: 24, pane: true, hint: 'Try ^(a|aa)+$, then (a+)+b and ^\\w+@\\w+$. Which one is slow in v0?' },
    { id: 'text', name: 'Your own text', type: 'text', start: '', max: 40, pane: true, hint: 'Leave it empty, and a’s with a b behind them take turns.' },
  ],
  meters: ['looks', 'letters read', 'cards kept'],
  harm: [
    { id: 'more', name: 'One more a', sub: 'The text grows by one letter.' },
    { id: 'evil', name: 'An evil text', sub: 'Twenty a’s, and then a b.' },
    { id: 'normal', name: 'A friendly text', sub: 'Twenty a’s, and nothing behind.' },
    { id: 'many', name: 'A hard pattern', sub: 'It keeps making new sets of lights.' },
  ],
  found: (r) => (r.kind === 'gaveUp' ? 'It gave up' : r.kind === 'crash' ? 'It does not end' : r.kind === 'memory' ? `${r.cards.toLocaleString('en-US')} cards to keep` : `${r.looks.toLocaleString('en-US')} looks`),
  harmHead: 'Looks for one search',
  harmHint: 'Send each text to each version. Which row stays red?',

  missions: [
    {
      name: 'It is only a list', version: 1, how: { twice: true },
      story: 'Somebody took a check out of v1. A list is a list, so why look first? Ordinary names still get the right answer.',
      cut: ['v1-add', 'if active.contains(&state) {'], near: 2, solve: ['evil'],
      hint: 'Where do two ways meet on this map? Send a text with many a’s through there, and watch the numbers.',
      lesson: 'Without the check a state stands in the list once for every way that leads to it, and the ways double. The test in_v1_every_a_costs_the_same notices it. Looks for 20 a’s: millions.',
    },
    {
      name: 'No limit for the table', version: 2, how: { keep: true },
      story: 'Somebody took the limit out of v2. Why throw good cards away? Every answer is still right.',
      cut: ['v2-next', 'if self.table.len() >= self.max_steps {'], near: 2, solve: ['many'],
      hint: 'Which pattern keeps making new sets of lights, one after the other?',
      lesson: 'Some patterns make new sets for a very long time, and each card costs memory. The limit throws the table away when it is full. The test the_table_of_v2_does_not_grow_without_end notices it.',
    },
  ],
  missionHarm: ['more', 'evil', 'normal', 'many'],
  lead: 'One check is missing in the code, and every answer is still right. Find a text that shows what it was for.',
  next: { slug: 'password-hashing', name: 'Password Hashing', say: 'Here slow was a mistake. When is slow exactly what you want?' },
};
