/* The parts of a picture that story.js and live.js both use (the drawing itself is pic.js). */
import { DOCS, QUESTIONS, RUN } from './pipeline.js';

export const card = (i) => ({ k: 't' + i, text: DOCS[i].short });
export const asked = (q, n = '') => ({ k: 'q' + q + (n === '' ? '' : ':' + n), text: QUESTIONS[q].short, q: true });
export const NAMES = [{ name: 'old model', short: 'old' }, { name: 'new model', short: 'new' }];

/* where a question lands: among the sentences that came out closest, more towards the closest one */
export function landing(hits, by) {
  let x = 0, y = 0, all = 0;
  for (const h of hits) { const w = Math.max(h.score, .02) ** 2, [px, py] = RUN.places[by(h.i)][h.i]; x += px * w; y += py * w; all += w; }
  return [x / all, y / all];
}

/* the pin of a question on a map and the lines to what it found. by(i): the model that made the numbers of sentence i there.
   labels: how many of the found sentences are named */
export function answer(q, hits, by, { key = 'q' + q, say = true, labels = 1, lines = 3 } = {}) {
  const right = hits[0]?.i === QUESTIONS[q].want, at = landing(hits.slice(0, 3), by);
  return {
    right,
    pin: { k: key, at, tone: right ? 'ok' : 'bad', ...(say ? { text: QUESTIONS[q].text, short: QUESTIONS[q].short } : {}) },
    lines: hits.slice(0, lines).map((h, n) => ({ pin: key, i: h.i, best: n === 0, bad: !right, ...(say && n < labels ? { text: DOCS[h.i].text, short: DOCS[h.i].short } : {}) })),
  };
}
