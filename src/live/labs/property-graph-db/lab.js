/* The property graph database as a lab page: what the frame (LabLive.astro, bench.js) needs to know. The four versions are in
   graph.js, the picture in picture.js and views.js, the episodes in story.js, the traffic in live.js. */
import { createPicture } from './picture.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'Alice wants the friends of her friends. A graph database finds them without reading everybody else\'s.',
  versions: [
    { name: 'one list', say: 'All friendships stand in one list, and every hop reads all of it.' },
    { name: 'own edges', say: 'Every person keeps their own friendships, so a hop reads only those.' },
    { name: 'name cards', say: 'A card leads straight to the person where the search starts.' },
    { name: 'cheapest way', say: 'Water floods the closest city first, and never leaves a city twice.' },
  ],
  code: CODE, pieces: PIECES, stage: createPicture, stories,
  picture: 'People with arrows for friendships, a list on the left, and a light that reads it. For the cheapest way, a map of cities and roads that fills with water.',

  live: createLive, cell,
  made: 'The strangers only know each other. How fast the light reads is a setting.',
  dials: [
    { id: 'hops', name: 'hops to follow', from: 1, to: 3, start: 3, show: (v) => `${v}` },
  ],
  meters: ['edges read', 'nodes looked at', 'answer'],
  harm: [
    { id: 'strangers', name: '1,000 strangers move in', sub: 'They only know each other.' },
    { id: 'circle', name: 'Close a circle', sub: 'Dave makes friends with Alice.' },
    { id: 'cut', name: 'End a friendship', sub: 'Alice is not friends with Carol any more.' },
    { id: 'road', name: 'Open a new road', sub: 'A short road from Lake to Harbor.' },
  ],
  found: (r) => (r.failed ? 'The search stops with an error' : r.broken ? 'A wrong answer' : 'A right answer'),
  harmHead: 'Edges read',
  harmHint: 'How many edges one question reads. A red field is a wrong answer. Fill the table.',

  missions: [
    {
      name: 'Been there', version: 3, how: { seen: true },
      story: 'Somebody made v3 faster: a city that has a way to it already gets no second one. Nobody ran the tests.',
      cut: ['v3-offer', 'if old.cost <= cost'], near: 2, put: 'if old.cost <= cost || self.best.contains_key(&node) {', solve: ['road'],
      hint: 'Which way to a city is found first: the shortest one, or the one with the fewest roads?',
      lesson: 'The first way that is found is the one with few roads, not the cheap one. A city is finished only when the water leaves it. Until then a cheaper way may replace the old one.',
    },
    {
      name: 'Two books', version: 2, how: { forget: true }, solve: ['cut'],
      story: 'Somebody took one line out of remove_edge. The friendship is gone from the big list. Is that all?',
      cut: ['v1-remove', 'self.own_edges.remove'], near: 1,
      hint: 'In how many places is one friendship written down?',
      lesson: 'An edge is written twice, in the big list and at its person. Remove it from one only, and the next search follows a number that leads nowhere. It stops with an error.',
    },
  ],
  missionHarm: ['circle', 'cut', 'road'],
  lead: 'One line is missing or changed in the code, and it looks fine. Show that it is not: break this graph.',
  next: { slug: 'kv-cache', name: 'In-Memory Cache (Redis-lite)', say: 'Every hop costs time. What if the answer is in memory already?' },
};
