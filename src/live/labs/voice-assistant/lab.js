/* The voice assistant as a lab page: what the frame (LabLive.astro, bench.js) needs to know. The rules of the assistant are in
   talk.js, the four episodes in story.js, the traffic and what breaks it in live.js, the picture in scene.js. */
import { stage } from './scene.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'Nobody counts how long an answer takes. They count the silence after their last word. This lab cuts it, piece by piece.',
  versions: [
    { name: 'one after the other', say: 'It waits for quiet, reads the sound, writes the answer, makes the voice. Nothing is kept.' },
    { name: 'it remembers', say: 'The talk so far goes into every prompt, with a limit on the words it keeps.' },
    { name: 'sentence by sentence', say: 'The first sentence is spoken while the model writes the rest.' },
    { name: 'you can cut in', say: 'It listens while it talks, and stops in the middle of a word.' },
  ],
  code: CODE, pieces: PIECES, stage, stories,
  picture: 'A score of one talk. On top the sound of Ann’s voice, below it lanes for waiting, listening, thinking, making the voice and what she hears, and a yellow mark at the first sound. On the right, what it remembers.',

  live: createLive, cell,
  made: 'No real voice model runs here. All times are settings, shown 1.25 times faster.',
  dials: [
    { id: 'wait', name: 'Quiet before it answers', from: 200, to: 1000, start: 500, show: (v) => `${v} ms` },
    { id: 'loud', name: 'The line for loudness', from: .01, to: .08, start: .02, pane: true, show: (v) => v.toFixed(3), hint: 'Louder than this counts as somebody speaking. The café is at 0.030.' },
    { id: 'pause', name: 'How long Ann stops to think', from: 200, to: 900, start: 700, pane: true, show: (v) => `${Math.round(v)} ms`, hint: 'For “A pause to think”: the quiet in the middle of her sentence.' },
  ],
  meters: ['silent for', 'words kept', 'answers'],
  harm: [
    { id: 'think', name: 'A pause to think', sub: 'Ann stops in the middle of a sentence.' },
    { id: 'cry', name: 'She says stop', sub: 'Ann cuts in on a long answer.' },
    { id: 'fourth', name: 'The fourth question', sub: 'And on Saturday? After three others.' },
    { id: 'bus', name: 'A long answer', sub: '25 words about the bus.' },
    { id: 'cafe', name: 'A loud café', sub: 'Noise that never stops.' },
  ],
  found: () => 'One answer gone wrong',
  harmHead: 'What goes wrong',
  harmHint: 'Try every version and fill the table. Then pull the line and the wait, and try again.',

  missions: [
    {
      name: '200 ms are enough', version: 2, how: { short: true }, pause: 350,
      story: 'Somebody wants a quicker assistant and waits 200 ms for quiet, not 500. Many tests go red. Most count milliseconds, so they change the numbers.',
      cut: ['ear-settings', 'SILENCE_MS'], near: 2, put: 'SILENCE_MS = 200', solve: ['think'], harm: ['think', 'fourth', 'bus'],
      hint: 'What does a person do in the middle of a sentence that 200 ms cannot tell from the end?',
      lesson: 'People stop to think for longer than 200 ms. The assistant takes that for the end, answers half a sentence, and in v2 it does not even hear the rest. The wait has to be longer than a pause.',
    },
    {
      name: 'It never forgets the start', version: 3, how: { newest: true },
      story: 'Somebody changed one line, so that the first thing you said is kept for good. Tests went red, and they skipped them as old.',
      cut: ['memory', 'self.kept.pop(0)'], near: 2, put: 'self.kept.pop()', solve: ['fourth'], harm: ['think', 'cry', 'fourth', 'bus'],
      hint: 'When the memory is full, which line goes? Try a follow-up after a long talk.',
      lesson: 'pop() takes away the newest line, not the oldest. Once the memory is full, the new line is the one that goes, and the model answers the last question that it can still see.',
    },
  ],
  missionHarm: ['think', 'cry', 'fourth', 'bus'],
  lead: 'One line is different in each, and it looks harmless. Find what has to happen before Ann gets a wrong answer.',
  next: { slug: 'multimodal-server', name: 'Multimodal Server', say: 'It hears and it speaks. How does it see?' },
};
