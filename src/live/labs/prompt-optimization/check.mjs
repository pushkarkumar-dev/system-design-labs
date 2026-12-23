/* Do the dice, the tickets, the toy model and the search of the page do what the Python code does? This writes down what
   the page's code gets, and labs/prompt-optimization/tests/test_page.py asks the Python code the same questions.
   node tools/labs_check.mjs prompt-optimization --write makes the file again. It also checks here that the fast way to
   the truth (quick) agrees with the toy model itself. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { INSTRUCTION, OutOfCalls, bestOf, createRandom, optimize, promptText, quick, score, search, shop, toyLlm } from './shop.js';

const short = (x) => +x.toFixed(6), VAGUE = 'Which team takes care of this ticket?';
function cases() {
  const out = [];
  for (const seed of [0, 1, 7, 190, 4294967297]) {
    const d = shop(seed), places = (p) => p.demos.map((e) => d.pool.indexOf(e)), few = d.validation.slice(0, 5);
    out.push({ what: 'shop', seed, first: [d.pool, d.validation, d.test, d.hidden].map((pile) => pile.slice(0, 3).map((e) => [e.ticket, e.team])) });
    for (const [version, trials, calls] of [[0, 10, 5000], [1, 10, 5000], [2, 10, 5000], [2, 40, 5000], [2, 100, 5000], [3, 10, 5000], [3, 20, 5000], [3, 30, 5000], [3, 100, 250], [3, 10, 139], [2, 10, 49]]) {
      let got; try { const r = optimize(version, toyLlm, d, { seed, trials, calls }); got = { demos: places(r.prompt), says: short(r.says), truth: short(r.truth), done: r.trials, spent: r.calls }; } catch (e) { got = { error: e instanceof OutOfCalls ? 'no calls' : 'not enough' }; }
      out.push({ what: 'optimize', seed, version: `v${version}`, trials, calls, ...got });
    }
    out.push({ what: 'search', seed, list: search(toyLlm, d.pool, few, 12, createRandom(seed), [VAGUE, INSTRUCTION]).map((t) => [t.prompt.instruction === VAGUE ? 0 : 1, places(t.prompt), short(t.score)]) });
  }
  const d = shop(3);
  for (const set of [[], [0, 1, 2, 3, 4], [7, 2]]) for (const instruction of [INSTRUCTION, VAGUE, 'Answer billing.']) {
    const prompt = { instruction, demos: set.map((i) => d.pool[i]) }; out.push({ what: 'llm', seed: 3, instruction, demos: set, says: d.test.slice(0, 25).map((e) => toyLlm(promptText(prompt, e.ticket))) });
  }
  for (const [prompts, examples] of [[10, 5], [10, 40], [200, 5], [1, 5]]) out.push({ what: 'best_of', prompts, examples, value: short(bestOf(prompts, examples, .75)) });
  return `[\n${out.map((c) => JSON.stringify(c)).join(',\n')}\n]\n`;
}
export default function check({ fail, write, root }) {
  for (const seed of [0, 5]) {
    const d = shop(seed), q = quick(d, 'hidden');
    for (let k = 0; k < 6; k++) { const set = createRandom(seed + k).places(20, k), slow = score(toyLlm, { instruction: INSTRUCTION, demos: set.map((i) => d.pool[i]) }, d.hidden); if (Math.abs(slow - q.score(set)) > 1e-12) fail('quick', `seed ${seed}, cards ${set}: the fast way says ${q.score(set)}, the toy model ${slow}`); }
  }
  const file = join(root, 'labs/prompt-optimization/tests/page_cases.json'), now = cases(); if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/prompt-optimization/tests/page_cases.json is not what the page does now: run it with --write, then pytest');
}
