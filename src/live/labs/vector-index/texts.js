/* The texts on the map. A real program lets a language model turn a text into hundreds of numbers. Here a text has two,
   so that it fits on a map, and the places are invented: 300 texts in six crowds, one crowd for each topic. The same seed
   always gives the same map, so the story, the traffic and the test in Rust see the same texts. */
import { around, dice } from './indexes.js';

export const TOPICS = [
  { name: 'Pets', at: [.30, .27] }, { name: 'Weather', at: [.88, .21] }, { name: 'Money', at: [1.45, .27] },
  { name: 'Cooking', at: [.44, .76] }, { name: 'Football', at: [1.03, .72] }, { name: 'Music', at: [1.60, .75] },
];
/* a topic that nobody wrote about before: it lies outside of everything */
export const NEW = { name: 'Space', at: [2.27, .5] };
export const WIDE = 1.9, WIDER = 2.6, SPREAD = .125, COUNT = 300;
export const topicOf = (id) => id % 6;
export function makeTexts(seed = 10, count = COUNT) { const random = dice(seed); return Array.from({ length: count }, (_, i) => around(TOPICS[i % 6].at, SPREAD, random)); }
