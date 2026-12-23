/* Speculative decoding as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The two models and the four versions are in decoder.js, the drawings of this lab in press.js, the scenes in scene.js,
   the four episodes in story.js, the traffic and what goes wrong in live.js. */
import { createPress } from './press.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'A big model needs a full lift of its weights for every single word. A small one writes ahead, and one lift checks it all.',
  versions: [
    { name: 'one by one', say: 'Every word costs one call of the big model.' },
    { name: 'guess and check', say: 'A small model writes five words ahead, and one call checks them all.' },
    { name: 'as far as it pays', say: 'It counts which guesses were good, and picks how far to guess next.' },
    { name: 'a second idea', say: 'Several guesses for the same place, all of them in one call.' },
  ],
  code: CODE, pieces: PIECES, stage: createPress, stories,
  picture: 'A line of words, and above it a heavy press on two chains: the big model. A pencil, the small model, writes glass words ahead. When the press comes down, the good ones turn to stone, and everything behind the first wrong one falls.',

  live: createLive, cell,
  made: 'Settings: a guess takes 20% of a lift, one lift has room for 153 words (as an A100).',
  dials: [
    { id: 'knows', name: 'like the big model', from: 0, to: 100, start: 70, show: (v) => `The small one is ${v}%` },
    { id: 'cost', name: 'What one guess costs', from: 5, to: 100, start: 20, versions: [1, 2, 3], pane: true, show: (v) => `${v}% of a lift`, hint: 'At 100% the small model is as slow as the big one.' },
    { id: 'K', name: 'Guesses in a row', from: 1, to: 12, start: 5, versions: [1], pane: true, show: String, hint: 'How far v1 writes ahead. v2 and v3 find that out by themselves.' },
    { id: 'people', name: 'People at the same time', from: 1, to: 400, start: 1, log: true, pane: true, show: String, hint: 'They all share one lift. It has room for 153 words, then it gets slower.' },
  ],
  meters: ['words a lift', 'guesses kept', 'speed'],
  harm: [
    { id: 'weak', name: 'A useless small model', sub: 'It knows one sentence. Race over 80 words.' },
    { id: 'slow', name: 'A slow small model', sub: 'One guess takes 70% of a lift.' },
    { id: 'full', name: '200 people at once', sub: 'They all share the same lift.' },
    { id: 'count', name: 'Count 4,000 words', sub: 'Is it still the text of the big model?' },
    { id: 'stop', name: 'Write 30 short texts', sub: 'Does each of them stop at its end?' },
  ],
  found: (r) => (r.harm === 'count' ? `${r.broken} of 100 words are wrong` : `${r.broken} texts ran past their end`),
  harmHead: 'Fast and right?',
  harmHint: 'Three races against v0, then two tests of the text. Try every version, and fill the table.',

  missions: [
    {
      name: 'The easy repair', version: 1, how: { repair: false }, knows: 100,
      story: 'Somebody found missing() too complicated. When a guess falls, v1 now draws a new word straight from the big model. What could be wrong with that?',
      cut: ['v1-check', 'repair = missing(p[i], q[i])'], put: 'repair = p[i]', near: 2, solve: [{ dial: ['knows', 10] }, 'count'],
      hint: 'A repair is only needed when a guess falls. Who guesses badly, and how often does each word come out then?',
      lesson: 'What the small model likes gets two chances, once as a guess and once as a repair. So the repair may only draw what the small model says too rarely. The text still reads well, and only counting shows the mistake.',
    },
    {
      name: 'The last word', version: 1, how: { cut: false }, knows: 0,
      story: 'Somebody took one line out of the loop. It ran after every step and seemed to change nothing, because the loop stops at the end of a text anyway.',
      cut: ['write', 'new = until(new, end)'], near: 2, solve: [{ dial: ['knows', 95] }, 'stop'],
      hint: 'v0 writes one word at a time. What can stand behind the end when five guesses come at once?',
      lesson: 'One step brings up to six words, and the end can be in the middle of them. A good small model writes on behind it, and the big one agrees, because a new text could start there. So every step has to be cut.',
    },
  ],
  missionHarm: ['count', 'stop'],
  lead: 'One line of the code is different, and the text still looks fine. Find the test that shows what is wrong with it.',
  next: { slug: 'model-quantizer', name: 'Model Quantizer', say: 'The big model still needs all of its memory. Does every weight need so many bits?' },
};
