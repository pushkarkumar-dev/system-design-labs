/* Does the engine on the page answer like the real one? This writes down what happens to a small library: the eight pages, a
   stuffed one, a book, an old page with a new text, one that goes, and a restart, with questions after each step.
   labs/search-engine/tests/page.rs does the same with the Rust code. node tools/labs_check.mjs search-engine --write makes the
   list again after a change. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createIndex, pack } from './engine.js';
import { ASKED, BOOK, NEWS, PAGES, stuffed, text } from './texts.js';

const QUESTIONS = [...ASKED.map(([q]) => q), 'the', 'database', 'a cold oven', 'bread', 'nothing'];
function life(version) {
  const index = createIndex(version), out = [`version ${version}`], add = (doc, t) => { index.add(doc, t); out.push(`add ${doc} ${t}`); };
  const ask = () => { for (const q of QUESTIONS) { const { hits, read } = index.search(q); out.push(`ask ${q} | ${version ? hits.map((h) => `${h.doc} ${h.score.toFixed(9)}`).join(' ') : `${read} ${hits.map((h) => h.doc).join(' ')}`}`.trimEnd()); } out.push(`bytes ${index.bytes()}`); };
  for (const doc of Object.keys(PAGES)) add(+doc, text(doc)); ask(); add(9, stuffed('database', 'index')); ask(); add(200, BOOK); ask(); add(1, NEWS); index.remove(5); out.push('remove 5'); ask();
  if (version === 3) { index.save(); index.open(); out.push('restart'); ask(); } return out;
}
const list = [[1, 3], [7, 1], [127, 130], [255, 1], [1000, 2], [20000, 40]].map(([doc, count]) => ({ doc, count }));
const cases = () => '# Made by: node tools/labs_check.mjs search-engine --write\n# What the engine on the page answered. tests/page.rs asks the real one. v0: the numbers read, then the pages. Later: page and points.\n\n'
  + `packed ${list.map((e) => `${e.doc} ${e.count}`).join(' ')} | ${pack(list).join(' ')}\n\n` + [0, 1, 2, 3].map((v) => life(v).join('\n')).join('\n\n') + '\n';

export default function check({ fail, write, root }) {
  const file = join(root, 'labs/search-engine/tests/page_cases.txt'), now = cases(); if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/search-engine/tests/page_cases.txt is not what the page does now: run it with --write, then cargo test');
}
