/* LoRA as a lab page: what the frame (LabLive.astro, bench.js) needs to know. The model and its training are in model.js,
   the walls and strips in scene.js, the four episodes in story.js, the traffic in live.js. */
import { createScene } from './scene.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'A model knows a lot, but it does not talk like your shop. LoRA teaches it that with two thin strips, and leaves the model alone.',
  versions: [
    { name: 'a whole copy', say: 'Every voice gets a copy of the whole model, and all of it is trained.' },
    { name: 'two thin strips', say: 'The model is frozen. Two strips beside it learn, and are pressed into a copy.' },
    { name: 'strips on hooks', say: 'One model for everybody. The strips change before each answer.' },
    { name: 'one pass for all', say: 'The strips of all voices are on at once, and all rows go through together.' },
  ],
  code: CODE, pieces: PIECES, stage: createScene, stories,
  picture: 'A wall of 64 by 64 numbers in the middle, and thin strips around two of its sides. Questions come in on the left, answers go out on the right, and below is the memory of the graphics card.',

  live: createLive, cell,
  made: 'One pass takes 0.35 s here. The answers are real: your browser runs the model.',
  dials: [
    { id: 'rate', name: 'questions a minute', from: 4, to: 240, start: 16, log: true, show: (v) => v.toLocaleString('en-US') },
    { id: 'voice', name: 'What your own bot says', type: 'text', start: 'hello my friend, your box is on the bus.', max: 44, pane: true, hint: 'Your browser trains two strips on your sentence. Then somebody asks your bot where the order is.' },
    { id: 'rank', name: 'Rank: how wide the strips are', from: 1, to: 8, start: 4, versions: [1, 2, 3], pane: true, show: String, hint: 'With 1 the bots talk nonsense. With 8 the strips cost twice as much as with 4, and say the same.' },
    { id: 'patience', name: 'Seconds until people give up', from: 3, to: 60, start: 6, pane: true, show: (v) => `${v} s`, hint: 'In v2 the last one in the line waits for all the answers before.' },
  ],
  meters: ['waiting', 'on the card', 'words a pass'],
  harm: [
    { id: 'crowd', name: 'Three more shops', sub: 'A robot, a yogi and a granny.' },
    { id: 'rush', name: 'Five ask at once', sub: 'Whoever waits too long goes away.' },
    { id: 'train', name: 'A shop trains again', sub: 'On the same card, while others work.' },
    { id: 'base', name: 'A new base model', sub: 'A better wall takes its place.' },
  ],
  found: (r) => (r.mixed ? `${r.broken} answers in the wrong voice` : r.plain ? 'A training that taught nothing' : `${r.broken} let down`),
  harmHead: 'Let down',
  harmHint: 'Shops without a bot, and people without an answer. Every event has another loser, so try every version.',

  missions: [
    {
      name: 'The quick one', version: 2, how: { lock: false }, patience: 60, rate: 4,
      story: 'Somebody took the lock out of v2. Nobody stands in line any more, and the answers start at once.',
      cut: ['v2-answer', 'with self.lock:'], near: 2, solve: ['rush'],
      hint: 'A test asks one question, waits for the answer, and asks the next one. What do customers do?',
      lesson: 'The second customer changes the strips while the first answer is half written. The rest of it comes out in the wrong voice. Either everybody waits, or every row carries its own strips as in v3.',
    },
    {
      name: 'The safe start', version: 3, how: { from: 0 }, rate: 12,
      story: 'Somebody lets both strips start at zero. It sounds safe: the bot begins exactly like the plain one.',
      cut: ['v1-layer', 'A.uniform_('], near: 2, solve: ['train'],
      hint: 'The bots of today were trained before the change. What happens to the next one?',
      lesson: 'The push for A comes through B, and the push for B comes through A. With zeros in both, each one waits for the other for ever. So A starts with random numbers, and only B starts at zero.',
    },
  ],
  missionHarm: ['rush', 'train', 'crowd'],
  lead: 'One line is missing in the code, and it looks fine. Show that it is not: make a bot talk with the wrong voice.',
  next: { slug: 'llm-eval', name: 'LLM Evaluation', say: 'You changed the model. Is it better, or were you lucky?' },
};
