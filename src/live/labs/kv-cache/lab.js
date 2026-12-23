/* The cache as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The cache is in shelf.js, the places of everything in sheet.js, what only this lab draws in stage.js, the four episodes
   in story.js, the traffic and the disasters in live.js. */
import { createStage } from './stage.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'A cache keeps answers close, so the database can rest. The hard part is letting go: what is old, and what has to leave?',
  versions: [
    { name: 'a map in each app', say: 'Each program keeps the answers on a shelf of its own.' },
    { name: 'one cache for all', say: 'The map moves into its own program, and both ask it over the network.' },
    { name: 'a shelf with an edge', say: 'A limit: when a new answer needs room, the one used longest ago goes.' },
    { name: 'a strip of paper', say: 'Every change is written down, and a restart reads it again.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'A café with two programs, the app and the website, and a slow database between them. Below them, prices lie as dishes on a shelf, each with a ring that runs down.',

  live: createLive, cell,
  made: 'The database takes 0.6 seconds here, and nobody waits longer than 4.',
  dials: [
    { id: 'rate', name: 'people a second', from: 1, to: 20, start: 4, log: true, show: (v) => String(v) },
    { id: 'places', name: 'Places on the shelf', from: 3, to: 8, start: 6, versions: [2, 3], pane: true, show: String, hint: 'More places keep more dishes. Every one of them costs memory.' },
    { id: 'good', name: 'Seconds a price is good', from: 5, to: 60, start: 20, pane: true, show: String, hint: 'Short: the database works harder. Long: an old price lives longer.' },
  ],
  meters: ['database asked', 'on the shelf', 'old prices'],
  harm: [
    { id: 'change', name: 'Two prices change', sub: 'Then people ask for them.' },
    { id: 'robot', name: 'A robot reads all', sub: '30 things nobody else wants.' },
    { id: 'kill', name: 'Kill it', sub: 'Then twelve people ask.' },
    { id: 'offer', name: 'Off as an offer ends', sub: 'It comes back after the offer.' },
    { id: 'stale', name: 'Off as prices change', sub: 'A delete can not arrive.' },
  ],
  found: (r) => (r.broken === 1 ? 'One without a right price' : `${r.broken} without a right price`),
  harmHead: 'No right price',
  harmHint: 'People who got an old price, or gave up waiting. Try every version, and fill the table.',

  missions: [
    {
      name: 'The easy line', version: 3, how: { left: true },
      story: 'Somebody changed v3: the strip says for how long a price is good, not until when. One test of the lab is red.',
      cut: ['v3-set', 'self.write(&[b"SET", key, value, b"PXAT"'], near: 2, put: 'self.write(&[b"SET", key, value, b"PX", left.as_bytes()])', solve: ['offer'],
      hint: 'A restart reads the strip again. When does the time of a line begin then?',
      lesson: 'A length of time starts again each time the strip is read. A point in time does not. So the log has to say until when a key is good.',
    },
    {
      name: 'The short strip', version: 3, how: { nodel: true }, rate: 1, good: 60,
      story: 'Somebody saved space in v3: when a price is deleted, nothing is written to the strip any more. Two tests are red.',
      cut: ['v3-del', 'self.write(&[b"DEL", key])?;'], near: 2, solve: ['change', 'kill'],
      hint: 'A new price reaches the cache as a delete. What does the strip say after it?',
      lesson: 'The delete leaves the memory, but not the strip. The old SET line is still there, and a restart brings the old price back.',
    },
  ],
  missionHarm: ['change', 'offer', 'kill'],
  lead: 'One line in v3 is different, and it looks fine. Show that it is not: make somebody hear an old price.',
  next: { slug: 'consistent-hashing', name: 'Consistent Hashing', say: 'The memory of one machine is full. Which of ten machines has the key?' },
};
