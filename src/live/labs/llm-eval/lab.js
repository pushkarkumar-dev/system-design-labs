/* LLM evaluation as a lab page: what the frame needs to know. The harness is in exam.js, the picture in stage.js, the
   four episodes in story.js, the hundred exams and the missions in live.js. */
import { createStage } from './stage.js';
import { stories } from './story.js';
import { SIZES, cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

export const lab = {
  one: 'Two models, one exam, and one of them scores higher. Is it better? Four ways to judge, and three of them get fooled.',
  versions: [
    { name: 'read the letter', say: 'The model writes an answer, and the harness looks for a letter in it.' },
    { name: 'ask for chances', say: 'The harness asks how likely each letter is, and takes the habit out.' },
    { name: 'error bars', say: 'A model wins only when luck alone can hardly explain its lead.' },
    { name: 'no leaks', say: 'Questions that stood in the training text are thrown out first.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'A scale from 30 to 100 right answers with a needle for each of two models. Under it, two sheets with a square for each question of the exam: white is right, dark red is wrong.',

  live: createLive, cell,
  made: 'The two models are simulated, and their real quality is a setting.',
  dials: [
    { id: 'gap', name: 'points A is really better', from: 0, to: 10, start: 3, show: (v) => (+v ? String(v) : 'none') },
    { id: 'size', name: 'Questions in one exam', type: 'choice', start: '100', options: SIZES.map((n) => [String(n), n.toLocaleString('en-US')]), pane: true, hint: 'Ten questions swing wildly. With 14,042 the needles hardly move.' },
  ],
  meters: ['exams', 'wrong winner', 'cannot tell'],
  harm: [
    { id: 'hundred', name: 'A hundred exams', sub: 'New questions every time.' },
    { id: 'talk', name: 'A starts to talk', sub: 'Sentences with no letter in them.' },
    { id: 'read', name: 'B has read the exams', sub: 'A quarter of the questions.' },
    { id: 'lucky', name: 'Five lucky answers', sub: 'B is a copy of A, plus luck.' },
    { id: 'blank', name: 'B only shrugs', sub: 'It says: I am not sure.' },
  ],
  found: (r) => (r.broken === 1 && r.of === 1 ? 'A wrong winner' : `${r.broken} wrong winners`),
  harmHead: 'Worse one wins',
  harmHint: 'How often a version names a model that is not better. Try every version, and fill the table.',

  missions: [
    {
      name: 'The tidy one', version: 2, how: { strict: true },
      story: 'Somebody tidied the comparison in v2: smaller than reads better. One test is red, and they call it too strict.',
      cut: ['v2-judge', 'if gap.low <= 0 <= gap.high:'], put: 'if gap.low < 0 < gap.high:', near: 1,
      solve: ['lucky'], harm: ['lucky', 'blank'],
      hint: 'The end of an error bar can lie exactly on zero. Which exam puts it there?',
      lesson: 'A bar that only touches zero does not rule it out. With < a copy of a model beats it, on five lucky answers.',
    },
    {
      name: 'The helpful one', version: 0, how: { guess: true },
      story: 'Somebody saw good answers marked wrong in v0. Their line takes the expected letter where none can be read. Two tests wanted the lost points, and were changed.',
      cut: ['v0-check', 'return [letter == question.answer'], put: 'return [(letter or q.answer) == q.answer for letter, q in pairs]', near: 2,
      solve: ['blank'], harm: ['blank'],
      hint: 'Which model would you send in, if every answer it cannot read counts as right?',
      lesson: 'What cannot be read is not right. With this line, a model that only says I am not sure gets 100 out of 100.',
    },
  ],
  missionHarm: ['lucky', 'blank'],
  lead: 'One line is different in the code, and it looks fine. Show that it is not: make the harness name the wrong winner.',
  next: { slug: 'prompt-optimization', name: 'Prompt Optimizer', say: 'You can measure a model. Can the computer find a better prompt by itself?' },
};
