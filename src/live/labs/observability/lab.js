/* The observability stack as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The shop and its watchers are in watch.js, the picture in picture.js, the four episodes in story.js, the traffic in live.js. */
import { many, stage } from './picture.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'Somebody waits for two seconds, and all your numbers look fine. Four ways to watch a shop, until one finds the reason.',
  versions: [
    { name: 'one average', say: 'Two numbers for each service: how many requests, and how long together.' },
    { name: 'twelve bars', say: 'A row of bars from fast to slow. Every request raises one of them.' },
    { name: 'a line for each', say: 'Every service writes a line for every request, with the name of the customer.' },
    { name: 'one thread', say: 'A number travels along with the request, and ties its bar and its lines together.' },
  ],
  code: CODE, pieces: PIECES, stage, stories,
  picture: 'Three services under each other: gateway, orders, stock. A request goes down and comes back up. To the right of each service stands what the version keeps of it.',

  live: createLive, cell,
  made: 'The clock runs at real speed. One light stands for many customers, and is slower.',
  dials: [
    { id: 'rate', name: 'customers a second', from: 50, to: 5000, start: 400, log: true, show: (v) => v.toLocaleString('en-US') },
    { id: 'keep', name: 'Lines that stay', from: 1e4, to: 1e8, start: 1e6, log: true, pane: true, versions: [2, 3], show: many, hint: 'More lines cost more memory. Let Fay and Gus call tomorrow, and see if theirs are still there.' },
  ],
  meters: ['customers', 'numbers kept', 'lines kept'],
  harm: [
    { id: 'slow', name: 'Two slow ones', sub: 'A cake for Fay, and wine for Gus.' },
    { id: 'eggs', name: 'A crash', sub: 'Somebody in stock drops the eggs.' },
    { id: 'ice', name: 'One that hangs', sub: 'The freezer does not open any more.' },
    { id: 'late', name: 'They call tomorrow', sub: 'A whole day of customers later.' },
    { id: 'cut', name: 'Cut the thread', sub: 'Orders forgets to hand the number on.' },
  ],
  found: (r) => r.words,
  harmHead: 'What you find out',
  harmHint: 'That it happened, who it was, or where it got stuck. Try every version, and fill the table.',

  missions: [
    {
      name: 'The helpful one', version: 1, how: { label: true },
      story: 'Somebody added the name of the customer to the labels of v1. Now the bars even know who waited.',
      cut: ['v1-count', 'who := Labels'], near: 2, put: 'who := Labels{r.Service, r.Status, r.Customer}', solve: ['late'],
      hint: 'It works well with the few customers of today. What does one new customer cost?',
      lesson: 'Every new name gets a row of twelve bars of its own, and it never goes away. A label must not have many different values. Names belong into lines and traces.',
    },
    {
      name: 'The tidy one', version: 3, how: { guard: false },
      story: 'Somebody moved this line to the end of the function, where it reads better, and took the word defer away.',
      cut: ['watch', 'defer finish('], near: 2, solve: ['eggs'],
      hint: 'A line at the end only runs when the function gets there. When does it not?',
      lesson: 'A crash leaves the function before its end, so the last line never runs. The worst request of the day is the one that leaves no mark. The trace ends in orders, and blames it.',
    },
  ],
  missionHarm: ['slow', 'eggs', 'late'],
  lead: 'One line is different in the code, and it looks fine. Show that it is not.',
  next: { slug: 'feature-flags', name: 'Feature Flags Service', say: 'You can see what goes wrong. Can you switch it off without a new version?' },
};
