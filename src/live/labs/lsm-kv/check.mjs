/* Does the store on the page do what the real one does? This lets the page work for a while, with all its disasters, and
   writes down what came in, which files were there at the end, and what it answered: the value, how many files it opened
   and how many records it read. labs/lsm-kv/tests/page.rs lets the Rust code do the same.
   node tools/labs_check.mjs lsm-kv --write makes the list again after a change. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createLive } from './live.js';
import { NAMES } from './sheet.js';

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const HOW = [{ harms: ['rush', 'remove'], size: 6, merge: 4, bits: 10 }, { harms: ['remove', 'kill', 'rush'], size: 5, merge: 3, bits: 4 }, { harms: ['kill', 'kill', 'remove'], size: 3, merge: 2, bits: 2 }, { harms: ['remove', 'rush', 'kill', 'rush'], size: 4, merge: 4, bits: 6 }];
function cases() {
  const out = []; for (const version of [0, 1, 2, 3]) for (const [i, { harms, size, merge, bits }] of HOW.entries()) {
    const live = createLive({ version, rate: 300, size, merge, bits, random: dice(version * 100 + i + 1) }), run = (sec) => { for (let t = 0; t < sec; t += 1 / 30) live.tick(1 / 30); };
    for (const harm of harms) { run(3); live[harm](); for (let n = 0; n < 200 && live.busy; n++) { run(.1); const { acts } = live.tell({ task: true }); if (live.busy && acts.length) acts[0][1](); } if (live.busy) throw new Error(`${harm} does not end in v${version}`); }
    live.rate = 1e-6; for (let n = 0; n < 900 && live.working; n++) run(.1); const { store } = live, asked = NAMES.filter((_, n) => n % 3 === version % 3 || 'qxy'.includes(NAMES[n][0]));
    out.push([`case v${version} keys ${size} merge ${merge} bits ${bits}`, `came ${live.history.map(([, key, value, killed]) => `${killed ? '!' : ''}${key}=${value ?? '-'}`).join(' ')}`, `files ${store.files.map((f) => f.k).join(' ')}`,
      ...asked.map((key) => { const got = store.get(key); return `ask ${key} ${got.value ?? '-'} ${got.opened} ${got.read}`; })].join('\n'));
  }
  return '# Made by: node tools/labs_check.mjs lsm-kv --write\n# What came in on the page (! is a kill in the middle of the flush), the files at the end, and for each question\n# the answer, how many files were opened and how many records were read. tests/page.rs asks the real store.\n\n' + out.join('\n\n') + '\n';
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/lsm-kv/tests/page_cases.txt'), now = cases(); if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/lsm-kv/tests/page_cases.txt is not what the page does now: run it with --write, then cargo test');
}
