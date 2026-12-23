/* Does the page count bytes as the real code does? This writes down, for every version, question and order of the rows,
   the bytes read, the answer and the groups opened. labs/columnar-storage/tests/page.rs asks the Rust code the same.
   node tools/labs_check.mjs columnar-storage --write makes the list again after a change. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { QUESTIONS, ask } from './file.js';

function cases() {
  const out = [];
  for (const data of ['sorted', 'shuffled', 'late']) for (const version of [0, 1, 2, 3]) for (const question of Object.keys(QUESTIONS)) {
    const a = ask(version, question, data);
    out.push(`${data} ${version} ${question} ${a.read} ${a.count} ${a.sum} ${a.opened} ${a.size}`);
  }
  return '# Made by: node tools/labs_check.mjs columnar-storage --write\n# rows, version, question, then: bytes read, rows found, sum of their amounts, groups opened, file size\n' + out.join('\n') + '\n';
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/columnar-storage/tests/page_cases.txt'), now = cases(); if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/columnar-storage/tests/page_cases.txt is not what the page does now: run it with --write, then cargo test');
}
