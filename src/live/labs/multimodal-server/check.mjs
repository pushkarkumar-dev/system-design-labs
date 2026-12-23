/* Does the model on the page do what the lab's code does? This writes down its answers, the places it runs and where it looks.
   labs/multimodal-server/tests/test_page.py asks the Python code for the same. node tools/labs_check.mjs multimodal-server --write
   makes the list again after a change. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LETTERS, answer, pictureCache, rowsOf } from './model.js';
import { ANA, BEN, SWAPPED } from './story.js';

function boards() {
  let seed = 7; const chance = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  return [ANA, SWAPPED, BEN, ...Array.from({ length: 9 }, () => Array.from({ length: 16 }, () => LETTERS[chance(LETTERS.length)]).join(''))];
}
function cases() {
  const out = [];
  for (const b of boards()) for (const version of [0, 1, 2]) for (const row of [1, 2, 3, 4]) { const got = answer(version, b, row); out.push({ rows: rowsOf(b), version, row, said: got.said, places: got.places, look: got.steps[0]?.look.map((x) => +x.toFixed(3)) }); }
  /* one cache over many questions, small enough that pictures have to leave it */
  const cache = pictureCache({ room: 3 }), many = boards(), kept = [0, 0, 1, 2, 0, 3, 1, 0, 4, 4, 2].map((i, q) => { const got = answer(3, many[i], 1 + (q % 4), cache); return { rows: rowsOf(many[i]), row: 1 + (q % 4), said: got.said, places: got.places }; });
  return JSON.stringify({ made_by: 'node tools/labs_check.mjs multimodal-server --write', cases: out, cache: { room: 3, asked: kept } }).replace(/\{"rows"/g, '\n{"rows"') + '\n';
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/multimodal-server/tests/page_cases.json'), now = cases(); if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/multimodal-server/tests/page_cases.json is not what the page does now: run it with --write, then pytest');
}
