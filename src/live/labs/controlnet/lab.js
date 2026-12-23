/* ControlNet as a lab page: what the frame (LabLive.astro, bench.js) needs to know. The model is in model.js, the picture
   in scene.js, the four episodes in story.js, the model at work in live.js. */
import { createScene } from './scene.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

const TRAINED = ['none', '100', '200', '800', '4,000'];
const scale = (i) => String(i / 2);

export const lab = {
  one: 'A word says what to paint, not where. ControlNet adds a drawing to a finished model, and begins by changing nothing.',
  versions: [
    { name: 'the word only', say: 'The model is frozen. It gets a word and noise, and nothing else.' },
    { name: 'a copy, joined', say: 'A copy of the encoder reads the drawing. Its joins start with random numbers.' },
    { name: 'joins of zeros', say: 'The same copy, but every join starts at zero. This is ControlNet.' },
    { name: 'two drawings', say: 'One copy for each kind of drawing. What they say is added up.' },
  ],
  code: CODE, pieces: PIECES, stage: createScene, stories,
  picture: 'A drawing on the left, the picture coming out of the noise on the right, and the model between them, with a copy of its first half beside it.',

  live: createLive, cell,
  made: 'A tiny model with 16 by 16 dots plays Stable Diffusion. Your browser runs it.',
  dials: [
    { id: 'trained', name: 'Training steps of the copy', from: 0, to: 4, start: 4, versions: [2], show: (i) => TRAINED[i] },
    { id: 'drawing', name: 'What Mira draws', type: 'choice', start: 'box', options: [['box', 'A box'], ['tent', 'A tent'], ['ball', 'A ball'], ['own', 'Her own']], pane: true, hint: 'You can also press or drag on her sheet, and paint it yourself.' },
    { id: 'word', name: 'The word', type: 'choice', start: '0', options: [['0', 'Red'], ['1', 'Green'], ['2', 'Blue']], pane: true, hint: 'The word sets the colour. The drawing sets the place.' },
    { id: 'loud', name: 'Scale of Mira’s copy', from: 0, to: 4, start: 2, versions: [3], pane: true, show: scale, hint: 'With 1 it counts as trained. With 0 the copy says nothing.' },
    { id: 'floorloud', name: 'Scale of Ravi’s copy', from: 0, to: 4, start: 2, versions: [3], pane: true, show: scale, hint: 'With 0 the floor goes where chance says.' },
  ],
  meters: ['on the lines', 'floor as drawn', 'pixels changed'],
  harm: [
    { id: 'move', name: 'Mira draws elsewhere', sub: 'A new shape in another place.' },
    { id: 'floor', name: 'Ravi draws a floor', sub: 'High up. Bright is near.' },
    { id: 'fresh', name: 'Nothing learned yet', sub: 'The training starts from the beginning.' },
  ],
  harmHead: 'Wrong pictures',
  harmHint: 'Each button paints four pictures. Try every version.',
  found: (r) => `${r.broken} of 4 wrong`,

  missions: [
    {
      name: 'Zero everything', version: 2, how: { zeroAll: true },
      story: 'Somebody read that zero is safe, and set every weight of the copy to zero. The training ran to its end, no error.',
      cut: ['v2-zero', 'for weight in new'], put: 'for weight in self.parameters():', near: 2,
      solve: ['move'], harm: ['move', 'fresh'],
      hint: 'Make Mira draw somewhere else, and see whether the copy hears it.',
      lesson: 'A join of zeros learns because the copy hands it something to multiply. Zero the copy too, and zero times zero stays zero. Two tests of the lab see it.',
    },
    {
      name: 'Fair shares', version: 3, how: { average: true },
      story: 'Somebody says two copies should count half each, so that together they make one. With one drawing all is well.',
      cut: ['v3-add', 'h + scale * more'], put: 'h + scale * more / len(controls)', near: 2,
      solve: ['floor'], harm: ['floor', 'move'],
      hint: 'With one copy this line changes nothing. Give the model two drawings, and look at Mira’s shape.',
      lesson: 'Each copy learned to push as hard as it needs on its own. Halve it, and it pushes half as hard. Copies are added, not averaged. A test with two drawings sees it.',
    },
  ],
  missionHarm: ['move', 'floor'],
  lead: 'One line is changed in the code, and it looks fine. Show that it is not: get a wrong picture out of the model.',
  next: { slug: 'sd-finetuner', name: 'SD LoRA Fine-Tuner', say: 'You can steer the shape. How does a model learn what your own dog looks like?' },
};
