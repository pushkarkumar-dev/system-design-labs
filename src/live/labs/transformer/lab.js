/* The transformer as a lab page: what the frame (LabLive.astro, bench.js) needs to know. The words and the small world they
   tell about are in cafe.js, the model in gpt.js and its trained weights in run.json, the picture in picture.js, the four
   episodes in story.js, the traffic in live.js. */
import { createStage } from './picture.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'Milk for Ben. Who gets milk? You look back, and you know it. A transformer learns to look back in the same way.',
  versions: [
    { name: 'one look back', say: 'The last word looks at all the others. To it they are a heap of words.' },
    { name: 'a whole block', say: 'Every word has a place, four heads look back, and then each word thinks.' },
    { name: 'two blocks', say: 'The second block looks at words that have looked already.' },
    { name: 'a KV cache', say: 'What it has read is kept. Only the new word goes through the model.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'A row of words. Streams rise from the earlier words and land on the last one, each as wide as its share. What a word took stays on it as a stripe, in the colours of the friends. On a second floor stand the same words, after one look.',

  live: createLive, cell,
  made: 'Reading a word takes 40 ms on each floor here: a setting, so that you can see it.',
  dials: [
    { id: 'friends', name: 'friends at a table', from: 2, to: 4, start: 2, show: String },
    { id: 'own', name: 'Your own words', type: 'text', start: '', max: 90, pane: true, hint: 'Try: soup for gus. pie for eli. who gets pie? You can press the words, then they look back too.' },
    { id: 'heat', name: 'Temperature', from: 0, to: 20, start: 0, pane: true, show: (v) => (v / 10).toFixed(1), hint: 'At 0 it takes the likeliest word every time. The higher, the more it throws dice.' },
  ],
  meters: ['right answers', 'how sure it was', 'reads for one word'],
  harm: [
    { id: 'first', name: 'Who was first?', sub: 'Ten tables, one question each.' },
    { id: 'gets', name: 'Who gets what?', sub: 'Ten tables, one question each.' },
    { id: 'rush', name: 'Hurry it', sub: 'Eight more words in four seconds.' },
    { id: 'long', name: 'Talk for too long', sub: 'Then ask for the very first order.' },
  ],
  harmHead: 'Mistakes',
  harmHint: 'Wrong answers and missing words. Try every version, and fill the table.',
  found: (r) => (r.harm === 'rush' ? `${r.broken} ${r.broken === 1 ? 'word' : 'words'} missing` : `${r.broken} wrong ${r.broken === 1 ? 'answer' : 'answers'}`),

  missions: [
    {
      name: 'The perfect student', version: 2, how: { mask: false },
      story: 'Somebody took one line out of v2 and trained it again. Now it is never wrong in practice, and 100 percent sure.',
      cut: ['v0-attention', 'scores.masked_fill('], near: 2, solve: ['gets'],
      hint: 'Press the last word while the next one is covered. Where does it look?',
      lesson: 'In training the next word is in the text already. Without the mask the model looks at it, and learns to copy. By itself it has nothing to copy. A test of the lab catches this: no word may see a later one.',
    },
    {
      name: 'The wrong table', version: 3, how: { forget: false },
      story: 'Somebody took one line out of v3. The cache is made once for everybody anyway, so why empty it each time?',
      cut: ['v3-generate', 'cache.length = 0'], near: 2, solve: ['first'],
      hint: 'One table alone never notices. What do the next guests hear?',
      lesson: 'The last guest\u2019s words are still in the cache, and the new ones go behind them. In a real service that is somebody else\u2019s data. A test of the lab catches it: the last text leaves nothing behind.',
    },
  ],
  missionHarm: ['first', 'gets'],
  lead: 'One line is missing in the code, and every answer looks right. Show that it is not: make it name the wrong friend.',
  next: { slug: 'llm-inference', name: 'LLM Inference Server', say: 'One answer works. What if a hundred people ask at the same time?' },
};
