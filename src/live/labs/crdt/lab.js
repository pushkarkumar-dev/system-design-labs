/* The shopping list as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The lists are in list.js, their picture in phones.js, the four episodes in story.js, the family and its tests in live.js. */
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { createStage } from './phones.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'Two phones change the same shopping list without a signal. A CRDT puts the lists together, and nobody loses anything.',
  versions: [
    { name: 'a plain set', say: 'A phone keeps what is on the list, and nothing else.' },
    { name: 'remember removes', say: 'A second set holds everything that was ever crossed off.' },
    { name: 'a tag for every add', say: 'A remove crosses out the adds it knows, and no others.' },
    { name: 'one number a phone', say: 'Old tags are deleted. A number says which adds a phone has seen.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'Phones with a shopping list each. Cards fly from phone to phone when they sync. Below the list, a box shows what the phone remembers about removed things.',

  live: createLive, cell,
  made: 'The people are simulated. A sync takes 0.7 seconds here.',
  dials: [{ id: 'gap', name: 'seconds between two syncs', from: 1, to: 12, start: 3, show: String }],
  meters: ['lists agree', 'entries a phone', 'wrong items'],
  harm: [
    { id: 'off', name: 'Cross the milk off', sub: 'Then all phones sync.' },
    { id: 'again', name: 'Buy milk again', sub: 'A week after it was crossed off.' },
    { id: 'both', name: 'Remove and add at once', sub: 'Two phones, no signal, one milk.' },
    { id: 'year', name: 'A year of milk', sub: 'On the list and off it, 52 times.' },
    { id: 'backup', name: 'Restore an old backup', sub: 'A new phone with the list of last week.' },
  ],
  harmHead: 'What goes wrong',
  harmHint: 'Every test starts with the same list. Try all versions, and fill the table.',
  found: (r) => (r.broken === 1 ? 'One wrong item' : `${r.broken} wrong items`),

  missions: [
    {
      name: 'The deaf phone', version: 3, how: { deaf: true },
      story: 'Somebody took one line out of Merge. Adding works, crossing off works, and the list looks fine.',
      cut: ['v3-news', 'l.Seen[phone] = max('], near: 1, solve: [{ press: 'take:ben:milk' }, 9],
      hint: 'Ana can cross off what Ana added. Who else would want to cross it off?',
      lesson: 'Ben has the milk, but nothing says that he has seen it. When he crosses it off, his phone looks like one that never got it, and the milk comes back. The tests of pkg/versions notice this.',
    },
    {
      name: 'The tidy one', version: 2, how: { tidy: true },
      story: 'Somebody found it silly to keep crossed-out tags, and deletes them. This bug was really in this lab until December 2026, and its 20 tests were green.',
      cut: ['v2-remove', 'l.removed[tag] = true'], near: 2, put: 'delete(l.added, tag)', solve: ['off'],
      hint: 'What does an empty place say to a phone that still has the milk?',
      lesson: 'The tag is gone on one phone, and nothing says that it was crossed off. So the next sync brings it back. No test of that list crossed a thing off, synced, and looked whether it was still gone.',
    },
  ],
  missionHarm: ['off', 'again', 'both'],
  lead: 'One line is different in the code, and it looks fine. Show that it is not: make this list tell a lie.',
  next: { slug: 'saga', name: 'Saga Orchestrator', say: 'Lists can be merged, money can’t. How do you undo half an order?' },
};
