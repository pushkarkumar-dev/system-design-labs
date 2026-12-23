/* ComfyUI's executor as a lab page: what the frame (LabLive.astro, bench.js) needs to know. The executors are in graph.js,
   the picture in scene.js, the three episodes in story.js, the traffic and what breaks it in live.js. */
import { stories } from './story.js';
import { cell, createLive, SEC, SMALL, SPEED } from './live.js';
import { CODE, PIECES } from './code.js';
import { big, stage } from './scene.js';

export const lab = {
  one: 'You change one number, and only what comes after it has to run. That is how ComfyUI makes the next picture so quickly.',
  versions: [
    { name: 'start again', say: 'All seven machines run, one after the other, for every picture.' },
    { name: 'keep the results', say: 'Every result is kept under its recipe, and used again when the recipe is the same.' },
    { name: 'make room', say: 'The model that was not used for the longest time leaves the GPU when another one needs its place.' },
  ],
  code: CODE, pieces: PIECES, stage, stories,
  picture: 'Seven machines with cables between them make one picture, from the file with the models on the left to the finished picture on the right. Below is the memory of the GPU, with the models that are in it.',

  live: createLive, cell,
  made: `Settings: ${SEC[4]} s to load a file, ${SEC[3]} s for the sampler, ${big(SPEED)} MB a second.`,
  dials: [
    { id: 'text', name: 'Your own words', type: 'text', start: 'a cat on a red sofa', max: 26, pane: true, hint: 'Type, and get your own picture. The stand-in for the model paints squares, and every letter changes them.' },
    { id: 'gpu', name: 'Memory of the GPU', from: 4, to: 24, start: 12, pane: true, show: (v) => `${v},000 MB`, hint: 'v2 needs room for the biggest model only. How little is too little?' },
  ],
  meters: ['machines ran', 'moved into the GPU', 'time'],
  harm: [
    { id: 'name', name: 'Give it another name', sub: 'The same picture, another file name.' },
    { id: 'word', name: 'Change one word', sub: 'A dog instead of the cat.' },
    { id: 'swap', name: 'Take another file', sub: 'Three other models, 6.9 GB.' },
    { id: 'small', name: 'Use a small computer', sub: `Its GPU has only ${big(SMALL)} MB.` },
  ],
  found: (r) => r.found || r.cell[2],
  harmHead: 'What you change',
  harmHint: 'Change one thing, and see what it costs in each version. You can also press the machines in the picture.',

  missions: [
    {
      name: 'The old cat', version: 2, how: { wire: false },
      story: 'Somebody tidied up the recipe and took out one line. Every order is right, and quicker than ever. But all day long it was the same order.',
      cut: ['v1-recipe', 'value = [keys[source], output]'], near: 2, solve: ['word'],
      hint: 'What does a machine still notice when something changes far in front of it?',
      lesson: 'The name of a cable stays the same when something else comes through it. Only the key of the machine in front of it says what comes. So a recipe has to hold everything in front of it, up to the very beginning.',
    },
    {
      name: 'Ask once', version: 2, how: { once: true }, harm: ['word', 'swap', 'small'],
      story: 'A model needs room, so another one goes out. Somebody wrote if instead of while, and it ran well for weeks, with one file.',
      cut: ['v2-use', 'while self.used() + model.mb > self.mb:'], put: 'if self.used() + model.mb > self.mb:', near: 2, solve: ['swap'],
      hint: 'How many models have to go out before the big one fits?',
      lesson: 'A small model went out, and a big one wanted to come in. While asks again after every model that has left. If asks only once and hopes for the best.',
    },
  ],
  missionHarm: ['name', 'word', 'swap', 'small'],
  lead: 'One line of the code is different, and it looks fine. Show that it is not: find the order that breaks it.',
  next: { slug: 'controlnet', name: 'ControlNet', say: 'The picture is good, but the shape is wrong. How do you steer it?' },
};
