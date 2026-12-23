/* The embedding pipeline as a lab page: what the frame (LabLive.astro, bench.js) needs to know.
   The rules are in pipeline.js, the scores of the real models in run.json, the picture in pic.js, the episodes in story.js,
   the traffic in live.js. */
import { createStage as createPicture } from './pic.js';
import { DOCS, RUN } from './pipeline.js';
import { stories } from './story.js';
import { cell, createLive } from './live.js';
import { CODE, PIECES } from './code.js';

const createStage = (canvas, o = {}) => createPicture(canvas, { ...o, places: RUN.places, topics: DOCS.map((d) => d.topic) });

export const lab = {
  one: 'A new model writes numbers that look like the old ones. Search the old map with them, and you get no error.',
  versions: [
    { name: 'one by one', say: 'Each text gets a run of the model for itself.' },
    { name: 'trays', say: 'Texts that come close together share a run, and repeats are remembered.' },
    { name: 'named maps', say: 'Every map carries the name of its model. A new model gets a new map.' },
  ],
  code: CODE, pieces: PIECES, stage: createStage, stories,
  picture: 'Texts wait, drop onto a tray and go through a model. Each one lands as a dot on a flat map, where texts that mean nearly the same stand close. A new model gets a second map in a second colour.',

  live: createLive, cell,
  made: 'A run: 7 ms to start, 1.2 ms per text, shown 60 times slower. The new model is a stand-in.',
  dials: [
    { id: 'rate', name: 'texts a second', from: 20, to: 600, start: 150, log: true, show: (v) => v.toLocaleString('en-US') },
    { id: 'tray', name: 'Places on the tray', from: 1, to: 16, start: 8, versions: [1, 2], pane: true, show: String, hint: 'The lab uses 32. A bigger tray shares the start among more texts.' },
    { id: 'wait', name: 'Longest wait on the tray', from: 0, to: 20, start: 5, versions: [1, 2], pane: true, show: (v) => `${v} ms`, hint: 'A lonely text waits this long before the model starts on it.' },
  ],
  meters: ['texts waiting', 'texts per run', 'right answers'],
  harm: [
    { id: 'quiet', name: 'A quiet hour', sub: 'Twenty questions, far apart.' },
    { id: 'storm', name: 'Everybody at once', sub: 'Forty texts in 20 ms.' },
    { id: 'same', name: 'Everybody asks the same', sub: 'Three texts, forty times.' },
    { id: 'model', name: 'A new model arrives', sub: 'Notes keep coming while it does.' },
    { id: 'early', name: 'Turn the switch early', sub: 'Three notes are not done yet.' },
  ],
  found: (r) => (r.broken === 1 ? 'One bad answer' : `${r.broken} bad answers`),
  harmHead: 'Bad answers',
  harmHint: 'Answers that are wrong or late, out of twenty. Try every version and fill the table.',

  missions: [
    {
      name: 'The thrifty one', version: 2, how: { thrifty: true },
      story: 'Mira saved some work: a new note gets its numbers once, and they go into both maps. The tests in test_embedding.py stay green.',
      cut: ['v2-add', 'self.embed([text], index.model)'], near: 2, put: '_, (vector,) = self.embed([text])', solve: ['model'],
      hint: 'Which model writes the numbers of a note that arrives while the new map is being filled?',
      lesson: 'Without a name, embed() uses the model that answers now, so the new map got old numbers. A test has to compare the numbers, not only count the notes.',
    },
    {
      name: 'The impatient one', version: 2, how: { loose: true },
      story: 'The last notes took long. Mira let the switch turn when at most one note in ten is missing. The tests in test_embedding.py stay green.',
      cut: ['v2-switch', 'if left > 0:'], near: 2, put: 'if left > len(self.texts) // 10:', solve: ['early'],
      hint: 'With six notes, one in ten is none. With thirty-six? Turn the switch before the job is done.',
      lesson: 'A map with holes answers every question and never finds what is missing. The switch has to wait for the last note, not for most of them.',
    },
  ],
  missionHarm: ['storm', 'model', 'early'],
  lead: 'One line of v2 was changed, and the tests in test_embedding.py stay green. Show that it is not fine: make the search give a bad answer.',
  next: { slug: 'tokenizer', name: 'Tokenizer', say: 'The model read sentences. Or did it read something smaller?' },
};
