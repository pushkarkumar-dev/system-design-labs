/* Does the page's pipeline do what the Python one does? This writes down when trays leave, what the memory knows, and the
   life of the two maps: every answer, every count of missing notes and every refused switch. The scores of the two models
   go along, so that labs/embedding-pipeline/tests/test_page.py can build a model that gives them and ask the real code.
   node tools/labs_check.mjs embedding-pipeline --write makes the file again after a change. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, DOCS, EACH, QUESTIONS, RUN, START, cost, createBatcher, createMemory, createStore } from './pipeline.js';

const ARRIVALS = [[0, 2, 4, 7], [0, .5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 6, 30], [0, 30, 60], [0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 9, 26, 60], Array.from({ length: 40 }, (_, k) => k * .5 + .01)];
function trays(arrivals, tray, wait) {
  const b = createBatcher({ tray, wait }), out = [];
  for (const at of arrivals) b.push({ at, text: 'a text' });
  for (const [what, run] of b.step(1e6)) if (what === 'run') out.push([Math.round(run.start * 1000) / 1000, run.jobs.length]);
  return { tray, wait, arrivals, leaves: out };
}
const memory = () => {
  const kept = createMemory(3), asked = [[0, 'a'], [0, 'b'], [0, 'a'], [1, 'a'], [0, 'c'], [0, 'b'], [0, 'a'], [1, 'a'], [1, 'a'], [0, 'b']];
  return { room: 3, asked, known: asked.map(([m, text]) => { const hit = kept.get(m, text); if (!hit) kept.put(m, text); return hit; }) };
};

function life(ops) {
  const store = createStore(), out = [];
  const run = {
    add: (i) => { store.add(i); }, upgrade: () => { store.upgrade(1); }, fill: (n) => store.fill(n), missing: () => store.missing().length,
    switch: () => { try { store.switch(); return true; } catch { return false; } }, ask: (q) => store.ask(q).map((h) => h.i),
  };
  for (const [op, arg] of ops) out.push([op, arg ?? null, run[op](arg) ?? null]);
  return out;
}
const all = (from, to) => Array.from({ length: to - from }, (_, k) => from + k);
const questions = all(0, QUESTIONS.length).map((q) => ['ask', q]), start = all(0, BASE).map((i) => ['add', i]), lately = all(BASE, DOCS.length).map((i) => ['add', i]);
const LIVES = [
  /* a new model: the map is filled beside the old one while new notes arrive */
  [...start, ['upgrade'], ['fill', 8], ...lately, ['ask', 0], ['fill', 8], ['ask', 5], ['fill', 8], ['fill', 8], ['fill', 8], ['switch'], ...questions],
  /* the switch is turned too early */
  [...start, ['upgrade'], ['fill', 8], ...lately, ['fill', 8], ['fill', 8], ['fill', 3], ['missing'], ['switch'], ['ask', 11], ['fill', 8], ['switch'], ...questions],
];

function cases() {
  return JSON.stringify({
    made: 'node tools/labs_check.mjs embedding-pipeline --write', models: RUN.models, ms: { start: START, each: EACH },
    docs: DOCS.map((d) => d.text), questions: QUESTIONS.map((q) => q.text), scores: RUN.scores,
    trays: ARRIVALS.flatMap((a) => [trays(a, 1, 0), trays(a, 8, 5), trays(a, 4, 12)]).map((t) => ({ ...t, runs_ms: t.leaves.map(([, n]) => Math.round(cost(n) * 1000) / 1000) })),
    memory: memory(), lives: LIVES.map(life),
  }) + '\n';
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/embedding-pipeline/tests/page_cases.json'), now = cases();
  if (write) writeFileSync(file, now);
  else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/embedding-pipeline/tests/page_cases.json is not what the page does now: run it with --write, then pytest');
}
