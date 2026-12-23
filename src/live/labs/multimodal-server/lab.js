/* The picture server as a lab page: what the frame (LabLive.astro, bench.js) needs to know. The tiny model and the four
   versions are in model.js, the four episodes in story.js, the traffic and what breaks it in live.js, and the picture in art.js. */
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';
import { stage } from './art.js';
import { MADE } from './model.js';

export const lab = {
  one: 'A model reads words. To read a picture too, it cuts it into squares and puts them in front of the words.',
  versions: [
    { name: 'one vector', say: 'The whole picture is averaged into one token.' },
    { name: 'every square', say: 'Each of the 16 squares is a token of its own.' },
    { name: 'KV cache', say: 'What was made of a token is kept while the answer is written.' },
    { name: 'picture cache', say: 'What was made of a picture is kept for the next question.' },
  ],
  code: CODE, pieces: PIECES, stage, stories,
  picture: 'A board of sixteen letters is cut into sixteen squares. They line up as tokens in front of the question. When the model writes a letter, threads go to the squares it looks at.',

  live: createLive, cell,
  made: `A tiny model that reads boards of letters (${MADE.date}). Speed is a setting.`,
  dials: [
    { id: 'rate', name: 'places a second', from: 10, to: 300, start: 45, log: true, show: (v) => String(Math.round(v)) },
    { id: 'text', name: 'Your own picture', type: 'text', start: '', max: 19, pane: true, hint: 'Four words of up to four letters, for example SUN MOON STAR SKY. Or press two squares to swap them.' },
  ],
  meters: ['right answers', 'places', 'waiting'],
  harm: [
    { id: 'swap', name: 'Swap two letters', sub: 'The same letters, in other places.' },
    { id: 'again', name: 'Ask about another row', sub: 'The picture is the same.' },
    { id: 'file', name: 'Save the file again', sub: 'Other letters, the same name.' },
  ],
  found: (r) => r.found,
  harmHead: 'What happens',
  harmHint: 'Try each one on every version, and fill the table.',

  missions: [
    {
      name: 'One is enough', version: 1, how: { average: true },
      story: 'Sixteen tokens for one small picture looked wasteful, so somebody averaged them into one. Every request still gets an answer, without any error.',
      cut: ['v1-answer', 'seen = model.see(squares(picture))'], put: 'seen = model.see(squares(picture)).mean(0, keepdim=True)', near: 2, solve: ['swap'], harm: ['swap'],
      hint: 'What does an average of sixteen squares forget?',
      lesson: 'An average is the same for every order of the squares, so no model can read a position out of it. The shapes still fit, so nothing crashes. Only tests that read a row fail.',
    },
    {
      name: 'The same name', version: 3, how: { byName: true },
      story: 'Hashing every pixel of every request looked like a waste. So the cache now finds a picture by its file name.',
      cut: ['v3-key', 'key += picture.digest()'], put: 'key += picture.name', near: 2, solve: ['file'], harm: ['file'],
      hint: 'When do two different pictures have the same name?',
      lesson: 'Two pictures can share one name, like photo.png. The cache has to know a picture by its pixels. The lab has a test for this: two pictures, one name.',
    },
  ],
  missionHarm: ['swap', 'again', 'file'],
  lead: 'One line of the code is different, and it looks fine. Show that it is not: find what breaks it.',
  next: { slug: 'comfyui-executor', name: 'ComfyUI Workflow Executor', say: 'A model can read a picture. What does it take to make one?' },
};
