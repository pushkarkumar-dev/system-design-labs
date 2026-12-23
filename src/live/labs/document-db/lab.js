/* The document database as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The store is in docs.js, the picture in wall.js, the episodes in story.js, the club at work in live.js. */
import { createStage } from './wall.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'Documents can all look different, and you can ask for any field. An index makes asking fast, and every save pays for it.',
  versions: [
    { name: 'memory only', say: 'Documents with any fields, held in the memory of the program.' },
    { name: 'a file', say: 'The documents are written to a file as typed bytes. A find reads all of them.' },
    { name: 'an index', say: 'A second list, with a tab for each value. A find reads only what is behind it.' },
    { name: 'the shortest list', say: 'With two lists that fit, it asks how long each is and takes the shorter.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'A wall of about a thousand small tiles, one for each document. A light runs over what a find reads. Lists of tabs stand at the side.',

  live: createLive, cell,
  made: 'The club and its members are made up. The rules are those of the Rust code.',
  dials: [
    { id: 'share', name: 'members in Lima', from: 1, to: 1000, start: 3, log: true, show: (v) => v.toLocaleString('en-US') },
    { id: 'ask', name: 'What Nia asks', type: 'choice', start: 'turns', options: [['turns', 'By turns'], ['city', 'city = Lima'], ['both', 'active and Lima'], ['active', 'active = yes'], ['id', 'A number']], pane: true, hint: 'By turns: a city, then two fields, then a number. Choose one to watch it again and again.' },
    { id: 'ix', name: 'Which indexes there are', type: 'choice', start: 'both', options: [['both', 'active and city'], ['city', 'city only'], ['all', 'all four'], ['none', 'none']], versions: [2, 3], pane: true, hint: 'Take one away and ask again. Add all four and watch what each save has to write.' },
  ],
  meters: ['documents read', 'found', 'lists per save'],
  harm: [
    { id: 'restart', name: 'Start it again', sub: 'The program stops, then comes back.' },
    { id: 'move', name: 'Ana moves', sub: 'She changes her city.' },
    { id: 'tear', name: 'Pull the plug', sub: 'In the middle of saving a member.' },
  ],
  found: (r) => (r.harm === 'move' ? 'A wrong name in the answer' : r.broken === 1 ? 'One saved member is gone' : `${r.broken.toLocaleString('en-US')} members are gone`),
  harmHead: 'What goes wrong',
  harmHint: 'Try each one in each version, and fill the table. Then turn the dial for Lima up.',

  missions: [
    {
      name: 'The busy one', version: 2, how: { keep: true },
      story: 'Somebody made save() shorter. The new value goes into the list, and that is enough, they say. Show that it is not.',
      cut: ['v2-save', 'index.remove(value, id);'], near: 2, solve: ['move'],
      hint: 'A document can change. What happens to the number under its old value?',
      lesson: 'The number stays under the old value, and the find believes its list. A save has to take the old entry out, too. Two tests notice.',
    },
    {
      name: 'The quick one', version: 1, how: { nocut: true },
      story: 'Somebody changed open(). New documents go to the end of the file, so the end is its length, they say.',
      cut: ['v1-open', 'this.file.set_len('], near: 2, put: 'this.end = bytes.len() as u64;', solve: ['tear'],
      hint: 'What is at the end of the file after the power failed in the middle of a save?',
      lesson: 'Half a document stays in the file, and new ones are written behind it. A reader stops at the half one, so nothing behind it is found. Two tests notice.',
    },
  ],
  missionHarm: ['restart', 'move', 'tear'],
  lead: 'One line of the code was changed, and it looks fine. Show that it is not: make the store give a wrong answer, or lose a member.',
  next: { slug: 'search-engine', name: 'Search Engine', say: 'An index finds a field. How do you find a word somewhere in a text?' },
};
