/* The search over documents as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The rules are in engine.js (the numbers in run.json come from a real run), the picture in strips.js, the episodes in
   story.js, the questions that keep coming in live.js. */
import { createStage } from './strips.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { LINE } from './engine.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'A helper answers from your documents. First it has to find the right few lines, and every way of searching misses something.',
  versions: [
    { name: 'by meaning', say: 'Text becomes numbers, and the strips with the closest numbers win.' },
    { name: 'and by words', say: 'A second search counts shared words, and both lists vote with their places.' },
    { name: 'read again', say: 'A second model reads the question and each of 20 strips together.' },
    { name: 'draw a line', say: 'A strip must score above a line, or the language model is not asked.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'A question, and a campsite handbook cut into paper strips. The strips fly into columns in the order of each search. The strip with the answer has a green edge.',

  live: createLive, cell,
  made: 'Scores of two real small models for ten questions. No language model runs here.',
  dials: [
    { id: 'pick', name: 'Which question', type: 'choice', start: 'all', options: [['all', 'All in turn'], ['0', 'E-47'], ['1', 'Puppy'], ['2', 'Canoe'], ['3', 'Party'], ['4', 'Bridge'], ['5', 'April'], ['6', 'Pool'], ['7', 'Sandals'], ['8', 'Ill'], ['9', 'Sauna']], pane: true, hint: 'Stay with one question and switch the versions above the picture.' },
    { id: 'strips', name: 'How long a strip may be', type: 'choice', start: 'read', options: [['read', '254 tokens'], ['long', '510 tokens']], pane: true, hint: 'A token is a short word or a piece of one. The first model reads 254 of them.' },
    { id: 'line', name: 'Height of the line', from: -12, to: 2, start: LINE, versions: [3], pane: true, show: String, hint: 'Higher: fewer wrong strips pass, and more right ones are thrown away.' },
    { id: 'own', name: 'Your own words', type: 'text', start: '', max: 40, pane: true, hint: 'Only the word search runs on these. The two models are not in this page.' },
  ],
  meters: ['answers arriving', 'strips for nothing', 'strips read again'],
  harm: [
    { id: 'code', name: 'Show an error code', sub: 'The washing machine says E-47.' },
    { id: 'puppy', name: 'Use other words', sub: 'A puppy, where the handbook says dog.' },
    { id: 'pool', name: 'Ask what is not there', sub: 'A swimming pool.' },
    { id: 'sandals', name: 'Lose the sandals', sub: 'Foxes come at night.' },
    { id: 'bridge', name: 'Ask about the bridge', sub: 'It stands at the end of a long text.' },
  ],
  harmHead: 'What the model gets',
  harmHint: 'Press each question in each version, and fill the table. Then try longer strips.',
  found: (r) => (r.kind === 'junk' ? 'Strips for nothing' : 'The answer is lost'),

  missions: [
    {
      name: 'The longer strips', version: 0, how: { long: true }, harm: ['bridge', 'puppy', 'sandals'],
      story: 'Max runs the campsite. He made the strips longer, because the model’s config file says 512. The quick tests stay green.',
      cut: ['v0-window', 'return self.embedder.max_seq_length - 2'], near: 1, put: 'return 512 - 2', solve: ['bridge'],
      hint: 'Some things stand near the end of a long strip. Ask about one of them.',
      lesson: 'The first model reads 254 tokens and drops the rest without a word. What stands behind that is never in its numbers, so search by meaning cannot find it.',
    },
    {
      name: 'Add up the scores', version: 1, how: { add: true }, harm: ['sandals', 'code', 'bridge'],
      story: 'Why count places, when both lists have scores? Somebody adds the scores up, and changes the tests until they are green.',
      cut: ['v1-vote', 'votes[one.index] += 1 / (60 + place)'], near: 2, put: 'votes[one.index] += one.score', solve: ['sandals'],
      hint: 'Which list has the larger numbers? Ask something that only the meaning finds.',
      lesson: 'A word score can be 9, and a meaning score is below 1. Added up, the word list decides alone, and what only the meaning found falls out of the three.',
    },
  ],
  missionHarm: ['bridge', 'sandals', 'code'],
  lead: 'One line of the code was changed, and it looks fine. Show that it is not: make the search lose an answer.',
  next: { slug: 'embedding-pipeline', name: 'Embedding Pipeline', say: 'Two texts were close in meaning. Who turned a million of them into numbers?' },
};
