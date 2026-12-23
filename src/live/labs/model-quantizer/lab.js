/* The model quantizer as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The rules are in quantizer.js, the picture in rulers.js and scene.js, the four episodes in story.js, the traffic in live.js. */
import { createRulers } from './rulers.js';
import { stories } from './story.js';
import { cell, createLive, found } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'A large model does not fit on your card. Give every number 4 bits, and one big number can ruin all the others. Unless you know how.',
  versions: [
    { name: '8 bits', say: 'A whole number from −127 to 127 for every weight, and one scale for the whole matrix.' },
    { name: '4 bits', say: 'Half as large: 15 levels, and still one scale for the whole matrix.' },
    { name: 'groups of 32', say: 'Every 32 weights get a scale of their own.' },
    { name: 'the real block', say: '18 bytes for 32 weights, as in the GGUF files of llama.cpp.' },
  ],
  code: CODE, pieces: PIECES, stage: createRulers, stories,
  picture: 'A row of 96 weights as bars above and below a zero line. Behind them a ruler of levels. Every bar jumps to a level, and what gets lost is red. Next to it the bytes of the file.',

  live: createLive, cell, found,
  made: 'Real weights of GPT-2. What happens to them is worked out here with the lab’s rules.',
  dials: [
    { id: 'rate', name: 'rows a minute', from: 8, to: 60, start: 18, show: String },
    { id: 'group', name: 'Weights in a group', type: 'choice', start: '32', options: [['8', '8'], ['32', '32'], ['96', '96']], versions: [2], pane: true, hint: 'Small groups need more scales. One group of 96 is v1 again.' },
  ],
  meters: ['error', 'bits a weight', 'ruined'],
  harm: [
    { id: 'spike', name: 'A giant weight', sub: 'Forty times a normal one.' },
    { id: 'bit', name: 'A flipped bit', sub: 'In the first scale of the file.' },
    { id: 'sink', name: 'Far below zero', sub: 'The largest one turns around.' },
    { id: 'twin', name: 'Twins', sub: 'Two of one size, up and down.' },
  ],
  harmHead: 'Ruined weights',
  harmHint: 'Of 96 weights, how many are ruined or come back wrong? Try every version.',

  missions: [
    {
      name: 'The sign that got lost', version: 2, how: { abs: false },
      story: 'Somebody tidied up one line of v2. On most rows the file is exactly the same as before.',
      cut: ['v2-quantize', 'size = np.abs(groups).max(axis=1)'], put: 'size = groups.max(axis=1)', near: 1, solve: ['sink'],
      hint: 'The line looks for the largest weight of a group. Largest, or farthest from zero?',
      lesson: 'Without abs() a weight far below zero is not seen, and the ruler is too short for it. Its level does not fit into 4 bits, only the low bits are kept, and it comes back above zero.',
    },
    {
      name: 'Line eight', version: 3, how: { clip: false },
      story: 'Somebody took out a line of v3 that looked useless. A level is almost never larger than 15.',
      cut: ['v3-levels', 'levels = levels.clip(max=15)'], near: 1, solve: ['twin'],
      hint: 'The farthest weight gets line −8. Which other weight would need line 8?',
      lesson: 'A weight as large as the farthest one, on the other side, gets number 16. Four bits end at 15, so 16 becomes 0, that is line −8. It comes back with the wrong sign.',
    },
  ],
  missionHarm: ['sink', 'twin'],
  lead: 'One line is different in the code, and it looks fine. Show that it is not: make a weight come back wrong.',
  next: { slug: 'lora-finetune', name: 'LoRA Fine-Tuning', say: 'The model fits on your computer now. How do you teach it something new there?' },
};
