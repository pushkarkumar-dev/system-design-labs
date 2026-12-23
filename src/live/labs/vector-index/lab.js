/* The vector index as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The four indexes are in indexes.js, the texts in texts.js, the picture in map.js, the episodes in story.js, the traffic in live.js. */
import { createStage } from './map.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'You ask about a hungry kitten. The right text says "feeding a young cat". A vector index finds it anyway.',
  versions: [
    { name: 'measure all', say: 'The question is compared with every single text.' },
    { name: 'cells', say: 'Borders cut the map into cells, and only the closest ones are opened.' },
    { name: 'links', say: 'Every text is linked to texts close by, and a search walks along the links.' },
    { name: 'short codes', say: 'Memory holds two bytes for each text. The whole vectors wait on the disk.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'A map with a dot for every text. Dots that stand close together mean nearly the same. A question lands on the map as a yellow pin, and the index looks for the closest dot.',

  live: createLive, cell,
  made: 'A real vector has hundreds of numbers. Here it has two, so that you can see it.',
  dials: [
    { id: 'count', name: 'texts on the map', from: 300, to: 3000, start: 300, log: true, show: (v) => v.toLocaleString('en-US') },
    { id: 'open', name: 'Cells that are opened', from: 1, to: 6, start: 1, versions: [1, 3], pane: true, show: (v) => `${v} of 12`, hint: 'More open cells miss less. But every text in them has to be looked at.' },
    { id: 'ef', name: 'Good texts the walk remembers', from: 1, to: 48, start: 16, versions: [2], pane: true, show: (v) => `${v}`, hint: 'With one, the light stops at the first dead end. With more, it looks around from all of them.' },
    { id: 'again', name: 'Texts that get a second look', from: 1, to: 200, start: 10, log: true, versions: [3], pane: true, show: (v) => `${v}`, hint: 'Each of them is read from the disk and measured exactly.' },
  ],
  meters: ['distances', 'of all texts', 'good answers'],
  harm: [
    { id: 'border', name: 'Ask between two topics', sub: 'Twenty questions, close to a border.' },
    { id: 'island', name: 'Write about something new', sub: 'Thirty texts about space arrive.' },
    { id: 'crowd', name: 'Write the same again', sub: 'Forty texts in nearly one place.' },
    { id: 'grow', name: 'Ten times more texts', sub: 'And nobody waits for long.' },
  ],
  found: (r) => (r.failed ? 'The search stops with an error' : r.late ? `${r.late} answers too late` : r.broken === 1 ? 'One wrong answer' : `${r.broken} wrong answers`),
  harmHead: 'Bad answers',
  harmHint: 'Wrong answers, or late ones, out of twenty. Fill the table, then turn the knobs until every field is a zero.',

  missions: [
    {
      name: 'The sociable one', version: 2, how: { friends: 'closest' }, ef: 24,
      story: 'Somebody took a line out of v2 that looked strange. Now a new text is linked to the closest texts, and to nothing else.',
      cut: ['v2-choose', 'near.retain('], near: 2, solve: ['grow'],
      hint: 'The closest texts of a pet text are pet texts. How does the light get from one topic to the next?',
      lesson: 'If all links go to the closest texts, every topic becomes an island. The strange line leaves out a friend of a friend, and so there is room for a link that leads away.',
    },
    {
      name: 'The forgetful one', version: 3, how: { seek: false }, open: 4, again: 200, harm: ['border', 'island'],
      story: 'Somebody took one line out of v3. A new vector is written where the file stands, and that is always its end. Is it?',
      cut: ['v3-add', 'self.file.seek('], near: 2, solve: ['island'],
      hint: 'Where does the file stand after somebody has searched?',
      lesson: 'A search reads vectors from the middle of the file, and there it stands. The next new vector overwrites an old one, and at its own place there is nothing.',
    },
  ],
  missionHarm: ['border', 'island', 'grow'],
  lead: 'One line is missing in the code, and it looks fine. Show that it is not: make this index give a bad answer.',
  next: { slug: 'property-graph-db', name: 'Property Graph DB', say: 'Here the links only helped to search. What if the links are the question?' },
};
