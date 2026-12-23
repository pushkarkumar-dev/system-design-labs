/* Does the harness on the page judge like the harness of the lab? This writes down what the models of the story answer
   and what the page makes of it, and the marks of some exams under "Break it". labs/llm-eval/tests/test_page.py hands
   them to the real code. node tools/labs_check.mjs llm-eval --write makes the file again after a change. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LETTERS, NOTHING, compare, dice, judge, prompt } from './exam.js';
import { BASE, HARMS, mark, quickSaid, sit } from './live.js';
import { DOCUMENTS, MODELS, REWORDED, RUNS, SHEET } from './story.js';

const bits = (l) => l.map(Number).join('');
function cases() {
  const q = SHEET.questions, ex = SHEET.examples, plain = (x) => ({ text: x.text, choices: x.choices, answer: x.answer });
  const models = MODELS.map((m) => ({ texts: q.map((x) => m.write(prompt(ex, x))), chances: q.map((x) => LETTERS.map((l) => m.chances(prompt(ex, x))[l])), habit: LETTERS.map((l) => m.chances(prompt(ex, NOTHING))[l]) }));
  const runs = RUNS.map((r) => ({ a: bits(r.marks[0]), b: bits(r.marks[1]), gone: bits(r.gone), said: r.said, bars: r.gap ? [r.a.low, r.a.high, r.b.low, r.b.high].map((x) => +x.toFixed(6)) : null }));
  const exams = [];
  for (const [harm, world] of Object.entries(HARMS)) for (const version of [2, 3]) for (let seed = 0, kept = 0; kept < 3 && seed < 40; seed++) {
    const random = dice(`case ${harm} ${version} ${seed}`), m = mark(version, sit(world.n || 100, 3, world, random), world, {}, random), [a, b] = m.marks;
    const said = quickSaid(a, b); if (['one', 'two', 'three'].some((s) => judge(compare(a, b, dice(s))) !== said)) continue;
    exams.push({ name: `${harm} v${version} ${seed}`, a: bits(a), b: bits(b), said }); kept++;
  }
  return JSON.stringify({ made_by: 'node tools/labs_check.mjs llm-eval --write', base: BASE, questions: q.map(plain), examples: ex.map(plain), models, documents: DOCUMENTS, reworded: REWORDED, runs, exams }) + '\n';
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/llm-eval/tests/page_cases.json'), now = cases(); if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/llm-eval/tests/page_cases.json is not what the page does now: run with --write');
}
