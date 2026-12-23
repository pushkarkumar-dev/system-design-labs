/* Does the search on the page hand over the same passages as the real one? This writes down, for both ways of cutting and every
   version, the first places of the list and what goes to the language model, and the word scores of a few other questions.
   labs/rag/tests/test_page.py runs the Python code on the numbers of run.json and has to answer the same.
   node tools/labs_check.mjs rag --write makes the list again after a change. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LINE, library, search } from './engine.js';

const OWN = ['Where is the canoe?', 'E-52: the coin!', 'Can I bring my own bread?', 'the the the', 'zebra', 'A night at the Otter cabin, 80 coins'];

function cases() {
  const out = [];
  for (const cut of ['read', 'long']) {
    const lib = library(cut);
    for (let q = 0; q < lib.questions.length; q++) for (let v = 0; v < 4; v++) for (const line of v === 3 ? [LINE, -11, -4] : [LINE]) {
      const r = search(q, v, { cut, line }); out.push(`ask | ${cut} | ${v} | ${line} | ${q} | ${r.list.slice(0, 8).map((f) => f.i).join(' ')} | ${r.given.join(' ')}`.trimEnd());
    }
    for (const text of OWN) out.push(`words | ${cut} | ${text} | ${search(text, 1, { cut }).words.slice(0, 6).map((f) => `${f.i}:${f.score.toFixed(6)}`).join(' ')}`.trimEnd());
  }
  return '# Made by: node tools/labs_check.mjs rag --write\n# What the search on the page answered. tests/test_page.py asks the Python code.\n# ask | how cut | version | line | question | first places | handed over\n' + out.join('\n') + '\n';
}

export default function check({ fail, write, root }) {
  const file = join(root, 'labs/rag/tests/page_cases.txt'), now = cases();
  if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/rag/tests/page_cases.txt is not what the page does now: run it with --write, then pytest');
}
