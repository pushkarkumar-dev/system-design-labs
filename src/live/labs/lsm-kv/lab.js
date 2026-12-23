/* The LSM tree as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The store is in store.js, the places of everything in sheet.js, what only this lab draws in stage.js, the four episodes in
   story.js, the traffic and the disasters in live.js. */
import { createStage } from './stage.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'A log is quick to write, but slow to search. An LSM tree sorts it into files, and looks at them from above.',
  versions: [
    { name: 'the log alone', say: 'Every question reads the log from the start to the end.' },
    { name: 'sorted files', say: 'A sorted table in memory falls to the disk as a file, again and again.' },
    { name: 'a card per file', say: 'A small card says which files need no look, and a merge makes one file of all.' },
    { name: 'merge by size', say: 'Only files of the same size are merged, so big ones stay untouched for long.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'Every customer has a column, in the order of the alphabet. On top is the table in memory, below it the log, and under that the files on the disk, the newest on top. Who asks looks down a column from above.',

  live: createLive, cell,
  made: 'Opening a file takes 1 ms here, shown 100 times slower.',
  dials: [
    { id: 'rate', name: 'requests a second', from: 40, to: 3000, start: 300, log: true, show: (v) => v.toLocaleString('en-US') },
    { id: 'size', name: 'Keys in a full memtable', from: 3, to: 16, start: 6, versions: [1, 2, 3], pane: true, show: String, hint: 'A small memtable makes many small files. All files are made again when you move it.' },
    { id: 'merge', name: 'Files that start a merge', from: 2, to: 8, start: 4, versions: [2, 3], pane: true, show: String, hint: 'More files: less writing, and more places to look at.' },
    { id: 'bits', name: 'Holes on a card for each key', from: 2, to: 16, start: 10, versions: [2, 3], pane: true, show: String, hint: 'A small card says maybe more often, although the key is not there.' },
  ],
  meters: ['waiting', 'files a question', 'writes a record'],
  harm: [
    { id: 'ask', name: 'Everybody asks', sub: '24 questions at once.' },
    { id: 'strangers', name: 'Strangers ask', sub: 'Nobody has seen these names.' },
    { id: 'rush', name: 'A rush of points', sub: '60 new records at once.' },
    { id: 'kill', name: 'Kill it in mid-flush', sub: 'Half a file, no memory.' },
    { id: 'remove', name: 'Delete an old key', sub: 'Its record lies deep down.' },
  ],
  found: (r) => (r.broken === 1 ? 'One without a right answer' : `${r.broken} without a right answer`),
  harmHead: 'No right answer',
  harmHint: 'People who got no answer in time, or a wrong one. Try every version, and fill the table.',

  missions: [
    {
      name: 'The tidy merge', version: 3, how: { tidy: true },
      story: 'Somebody changed one sign in v3. Now every merge throws the tombstones away, and the files are smaller.',
      cut: ['v3-merge', 'if count == self.tables.len()'], near: 2, put: 'if count <= self.tables.len() {', solve: ['remove'],
      hint: 'A tombstone covers something. Where does the old record of a deleted key lie?',
      lesson: 'A small merge does not see the older files below. One of them may still have the old record, and without its tombstone the key is back. Only a merge down to the oldest file may drop it.',
    },
    {
      name: 'The short answer', version: 3, how: { trust: true },
      story: 'Somebody made v3 quicker: when a card says maybe, one look into that file has to be enough.',
      cut: ['v2-get', 'if let Some(value) = table.find(key)? {'], near: 2, put: 'let value = table.find(key)?.unwrap_or(Value::Tombstone);', solve: [{ dial: ['bits', 5] }, 'ask'],
      hint: 'With ten holes for each key, a card is wrong about once in a hundred times. What if it had fewer?',
      lesson: 'A card says no or maybe, and never yes. All seven places of a key can be punched by other keys. Then the file does not have it, and the store has to go on to the next one.',
    },
  ],
  missionHarm: ['ask', 'kill', 'remove'],
  lead: 'One line is different in the code, and it looks fine. Show that it is not: make somebody hear a wrong answer.',
  next: { slug: 'btree-kv', name: 'B-Tree KV Store', say: 'One read here may ask several files. Can a database always know where to look?' },
};
